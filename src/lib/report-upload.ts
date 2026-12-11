import "server-only";
import type { Part } from "@google/genai";

export class UploadError extends Error {
    constructor(message: string, readonly status = 400) { super(message); }
}

export async function boundedForm(request: Request, maxBytes: number) {
    const contentType = request.headers.get("content-type") ?? "";
    if (!contentType.toLowerCase().startsWith("multipart/form-data;")) throw new UploadError("Send the report as a form.");
    const limit = maxBytes + 32 * 1024;
    if (Number(request.headers.get("content-length")) > limit) throw new UploadError("Media upload is too large.", 413);
    const reader = request.body?.getReader();
    if (!reader) throw new UploadError("The report is empty.");
    const chunks: Uint8Array<ArrayBuffer>[] = [];
    let size = 0;
    let timedOut = false;
    const timer = setTimeout(() => {
        timedOut = true;
        void reader.cancel().catch(() => {});
    }, 20_000);
    try {
        while (true) {
            const { done, value } = await reader.read();
            if (timedOut) throw new UploadError("Upload timed out. Try a smaller file or a text report.", 408);
            if (done) break;
            size += value.byteLength;
            if (size > limit) {
                void reader.cancel().catch(() => {});
                throw new UploadError("Media upload is too large.", 413);
            }
            chunks.push(new Uint8Array(value));
        }
        return await new Response(new Blob(chunks), { headers: { "Content-Type": contentType } }).formData();
    } finally {
        clearTimeout(timer);
        reader.releaseLock();
    }
}

export async function mediaPart(value: FormDataEntryValue | null, limit: number, audioOnly = false): Promise<Part | undefined> {
    if (!value) return;
    if (typeof value === "string" || !value.size) throw new UploadError("Choose a supported photo, audio clip, or video.");
    if (value.size > limit) throw new UploadError("Media upload is too large.", 413);
    const mimeType = value.type.split(";")[0].toLowerCase();
    const data = Buffer.from(await value.arrayBuffer());
    const ascii = (start: number, end: number) => data.toString("ascii", start, end);
    const valid = mimeType === "image/jpeg" ? data[0] === 255 && data[1] === 216
        : mimeType === "image/png" ? data.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))
        : mimeType === "image/webp" ? ascii(0, 4) === "RIFF" && ascii(8, 12) === "WEBP"
        : mimeType === "audio/webm" || mimeType === "video/webm" ? data.readUIntBE(0, Math.min(4, data.length)) === 0x1a45dfa3
        : ["audio/mp4", "video/mp4", "video/quicktime"].includes(mimeType) && ascii(4, 8) === "ftyp";
    if (!valid || (audioOnly && !["audio/webm", "audio/mp4"].includes(mimeType))) {
        throw new UploadError(audioOnly ? "Record WebM or MP4 audio." : "Use JPEG, PNG, WebP, WebM, MP4, or MOV media.", 415);
    }
    return { inlineData: { mimeType: mimeType === "video/quicktime" ? "video/mov" : mimeType, data: data.toString("base64") } };
}
