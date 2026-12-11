import "server-only";
import { Type, type Part, type Schema } from "@google/genai";
import { generateGemini } from "./gemini-client";

export const stringField: Schema = { type: Type.STRING };
export const enumField = (values: readonly string[]): Schema => ({ type: Type.STRING, enum: [...values] });

export async function interpretReport(prompt: string, text: string, media: Part | undefined, properties: Record<string, Schema>, agent: string, signal: AbortSignal, context?: string) {
    const contents = [{ text: JSON.stringify({ report: text, currentConditions: context }) }, ...(media ? [media] : [])];
    const answer = await generateGemini({ contents, config: {
        systemInstruction: prompt,
        responseMimeType: "application/json",
        responseSchema: { type: Type.OBJECT, properties, required: Object.keys(properties) },
    } }, { agent, signal, tokenBudget: 1400 });
    return { fields: JSON.parse(answer.text) as Record<string, unknown>, model: answer.model_id };
}

export function fieldText(value: unknown, max = 1000) {
    return typeof value === "string" ? value.trim().slice(0, max) : "";
}
