// The relay token is kept per device, so a workbook syncs only after the user connects it here.
// Otherwise any file with these tabs, from anyone, would place and remove orders by itself.
type Store = Pick<Storage, "getItem" | "setItem">;
/** Office.context.document.settings: saved inside the workbook. */
export type Doc = { get(name: string): unknown; set(name: string, value: string): void; saveAsync(done: (r: any) => void): void };

const ID = "caltab.workbook";

export function binding(doc: Doc, store: Store, partition = "") {
  const key = `${partition}caltab.workbooks`;
  const allowed = (): string[] => JSON.parse(store.getItem(key) ?? "[]");
  return {
    bound: () => allowed().includes(String(doc.get(ID))),
    async connect() {
      // always a new id: one that came with the file may be known to whoever sent it
      const id = crypto.randomUUID();
      doc.set(ID, id);
      await new Promise<void>((done, fail) =>
        doc.saveAsync((r) => (r.status === "failed" ? fail(new Error(`could not mark the workbook: ${r.error?.message}`)) : done())),
      );
      store.setItem(key, JSON.stringify([...allowed(), id]));
    },
  };
}
