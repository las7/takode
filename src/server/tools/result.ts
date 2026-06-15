/**
 * Shape a tool return with both a human-readable `text` rendering (for agents that
 * don't read structured content) and the typed `structuredContent` payload. The
 * cast bridges our precise result interfaces to the SDK's `Record<string, unknown>`
 * structured-content slot; the data is serialized to JSON on the wire regardless.
 */
export function toolResult(text: string, structured: unknown) {
  return {
    content: [{ type: 'text' as const, text }],
    structuredContent: structured as Record<string, unknown>,
  };
}
