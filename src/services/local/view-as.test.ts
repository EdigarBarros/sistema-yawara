import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildSeed } from "@/data/demo/seed";
import { USR } from "@/data/demo/organization";
import { useSession } from "@/stores/session";
import { setDBForTests, getDB } from "./db";
import { disableLatencyForTests, setActorForTests } from "./context";
import { localNotifications } from "./system";
import { localOrganization } from "./organization";
import { VIEW_ONLY_MESSAGE } from "../view-as-guard";

disableLatencyForTests();

const viewAs = (acting: boolean) =>
  useSession.setState({ viewAs: { uid: USR.bruno, name: "Pessoa vista", realUid: USR.rebeca, returnTo: "/inicio", acting } });

beforeEach(() => {
  setDBForTests(buildSeed(new Date("2026-10-14T15:00:00-03:00")));
  setActorForTests(USR.rebeca);
});
afterEach(() => useSession.setState({ viewAs: null }));

describe("“ver como” somente leitura", () => {
  it("recusa gravações enquanto só olha", async () => {
    viewAs(false);
    const before = getDB().departments.length;
    await expect(localOrganization.createDepartment({ name: "Teste", shortName: "TST", description: "" } as never)).rejects.toThrow(VIEW_ONLY_MESSAGE);
    expect(getDB().departments.length).toBe(before);
  });

  it("não marca os avisos da pessoa como lidos", async () => {
    viewAs(false);
    const id = getDB().notifications[0].id;
    const readBy = [...getDB().notifications[0].readBy];
    await localNotifications.markRead(id);
    expect(getDB().notifications.find((n) => n.id === id)!.readBy).toEqual(readBy);
  });

  it("com “Agir como” a gravação volta a passar pelas regras normais", async () => {
    viewAs(true);
    const before = getDB().departments.length;
    await localOrganization.createDepartment({ name: "Teste", shortName: "TST", description: "" } as never);
    expect(getDB().departments.length).toBe(before + 1);
  });
});
