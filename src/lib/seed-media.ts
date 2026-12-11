import seed from "@/seed/seed_data.json";

const media = new Set(seed.map(event => event.raw_input).filter(input => input.startsWith("/SeedData/")));

export function isSeedMedia(input: string) {
    return media.has(input);
}
