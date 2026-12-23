import { EnvironmentId, OrchestrationMessageContext, ThreadId } from "@t3tools/contracts";
import { projectComposerContextForProvider } from "@t3tools/shared/composerContextReferences";
import * as Schema from "effect/Schema";
import { describe, expect, it } from "vite-plus/test";

import {
  SUBCHAT_CONTEXT_KIND,
  subchatFamily,
  subchatFamilyContext,
  subchatFamilySignature,
} from "./subchatContext";

const encodeContext = Schema.encodeSync(OrchestrationMessageContext);
const decodeContext = Schema.decodeUnknownSync(OrchestrationMessageContext);

const member = (id: string) => ({
  environmentId: EnvironmentId.make("local"),
  id: ThreadId.make(id),
  title: `Chat ${id}`,
});
const links = new Map([
  ["a", { parentKey: "root", title: "Chat root" }],
  ["b", { parentKey: "root", title: "Chat root" }],
  ["gone", { parentKey: "root", title: "Chat root" }],
  ["a1", { parentKey: "a", title: "Chat a" }],
]);
const read = (key: string) => (key === "gone" ? null : member(key));

describe("sub-chat family", () => {
  it("names the parent and the live siblings", () => {
    const family = subchatFamily("a", links, read);
    expect(family?.parent.id).toBe("root");
    expect(family?.siblings.map(({ id }) => id)).toEqual(["b"]);
    expect(subchatFamily("a1", links, read)?.siblings).toEqual([]);
  });

  it("has none for a top chat, or once the parent is gone", () => {
    expect(subchatFamily("root", links, read)).toBeNull();
    expect(subchatFamily("a1", links, (key) => (key === "a" ? null : member(key)))).toBeNull();
  });

  it("is told again only when a member joins or leaves", () => {
    const told = subchatFamilySignature(member("root"), [member("b"), member("c")]);
    expect(subchatFamilySignature(member("root"), [member("c"), member("b")])).toBe(told);
    expect(subchatFamilySignature(member("root"), [member("b")])).not.toBe(told);
  });

  it("reaches the agent: the text refers to the record that names the chats", () => {
    const { text, record } = subchatFamilyContext({
      parent: member("root"),
      siblings: [member("b")],
      label: "Sub-chat of Chat root",
      id: "message-1",
    });
    // As it goes over the wire, then as the server writes the agent's prompt.
    const wire = encodeContext({ version: 1, records: [record] });
    const { records } = decodeContext(JSON.parse(JSON.stringify(wire)));
    const prompt = projectComposerContextForProvider({ text: `Check it.\n\n${text}`, records });
    expect(prompt).toContain("Check it.");
    expect(prompt).toContain(`kind="${SUBCHAT_CONTEXT_KIND}"`);
    expect(prompt).toContain('"parent":{"threadId":"root","title":"Chat root"}');
    expect(prompt).toContain('"siblings":[{"threadId":"b","title":"Chat b"}]');
    expect(prompt).toContain("t3_thread_send");
    expect(prompt).not.toContain("unavailable");
  });
});
