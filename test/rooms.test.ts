import { describe, it, expect, beforeEach } from "vitest";
import { RoomRegistry } from "../src/server/rooms";

const NOW = 1_700_000_000_000;
const HOUR = 3_600_000;
const LATER = NOW + 24 * HOUR;
const code = (c: string) => expect.objectContaining({ code: c });

describe("RoomRegistry (party list)", () => {
  let reg: RoomRegistry;
  beforeEach(() => {
    reg = new RoomRegistry();
  });

  const create = (room = "r", over: Record<string, unknown> = {}) =>
    reg.createParty(room, {
      clientId: "c1",
      nickname: "A",
      positions: ["MID"],
      settings: { queue: "SOLO", scheduledAt: LATER },
      now: NOW,
      ...over,
    });

  it("creates a party with the creator as first member", () => {
    create();
    const dto = reg.roomDTO("r", NOW, "c1");
    expect(dto.parties).toHaveLength(1);
    expect(dto.parties[0]?.count).toBe(1);
    expect(dto.parties[0]?.members[0]?.mine).toBe(true);
    expect(dto.parties[0]?.members[0]?.positions).toEqual(["MID"]);
    expect(dto.parties[0]?.capacity).toBe(5);
  });

  it("never exposes another viewer's identity — only nickname/positions and a personal mine flag", () => {
    create();
    const asStranger = reg.roomDTO("r", NOW, "someone-else");
    const member = asStranger.parties[0]?.members[0];
    expect(member).toEqual({ nickname: "A", positions: ["MID"], mine: false });
    expect(Object.keys(member ?? {})).not.toContain("clientId");
  });

  it("holds multiple parties per room", () => {
    create();
    create("r", { clientId: "c2", positions: ["TOP"] });
    expect(reg.roomDTO("r", NOW, "c1").parties).toHaveLength(2);
  });

  it("joins with multiple lanes and caps at 5 people", () => {
    const p = create();
    for (const c of ["c2", "c3", "c4", "c5"]) {
      reg.join("r", p.id, { clientId: c, nickname: c, positions: ["MID", "TOP"], now: NOW }, NOW);
    }
    expect(reg.roomDTO("r", NOW, "c1").parties[0]?.count).toBe(5);
    expect(() =>
      reg.join("r", p.id, { clientId: "c6", nickname: "F", positions: ["MID"], now: NOW }, NOW),
    ).toThrowError(code("PARTY_FULL"));
  });

  it("removes the party and the empty room when the last member leaves", () => {
    const p = create();
    reg.leave("r", p.id, "c1", NOW);
    expect(reg.roomDTO("r", NOW, "c1").parties).toHaveLength(0);
    expect(reg.size()).toBe(0);
  });

  it("drops parties whose scheduled time has passed", () => {
    create("r", { settings: { queue: "SOLO", scheduledAt: NOW + HOUR } });
    expect(reg.roomDTO("r", NOW, "c1").parties).toHaveLength(1);
    expect(reg.roomDTO("r", NOW + HOUR, "c1").parties).toHaveLength(0);
  });

  it("throws PARTY_NOT_FOUND when joining a missing party", () => {
    expect(() =>
      reg.join("r", "nope", { clientId: "x", nickname: "X", positions: ["MID"], now: NOW }, NOW),
    ).toThrowError(code("PARTY_NOT_FOUND"));
  });

  describe("updateSettings — owner-only", () => {
    it("clears member lanes when the owner switches the party to ARAM", () => {
      const p = create();
      reg.updateSettings("r", p.id, "c1", { queue: "ARAM" }, NOW);
      expect(reg.roomDTO("r", NOW, "c1").parties[0]?.members[0]?.positions).toEqual([]);
    });

    it("reports the creator as isOwner and everyone else as not", () => {
      const p = create();
      reg.join("r", p.id, { clientId: "c2", nickname: "B", positions: ["TOP"], now: NOW }, NOW);
      expect(reg.roomDTO("r", NOW, "c1").parties[0]?.isOwner).toBe(true);
      expect(reg.roomDTO("r", NOW, "c2").parties[0]?.isOwner).toBe(false);
    });

    it("rejects settings changes from anyone but the owner", () => {
      const p = create();
      reg.join("r", p.id, { clientId: "c2", nickname: "B", positions: ["TOP"], now: NOW }, NOW);
      expect(() => reg.updateSettings("r", p.id, "c2", { queue: "ARAM" }, NOW)).toThrowError(code("NOT_OWNER"));
      // 거부됐으니 설정은 그대로 바뀌지 않아야 함
      expect(reg.roomDTO("r", NOW, "c1").parties[0]?.settings.queue).toBe("SOLO");
    });

    it("throws NOT_OWNER even for a non-member stranger (not just other members)", () => {
      const p = create();
      expect(() => reg.updateSettings("r", p.id, "someone-else", { queue: "ARAM" }, NOW)).toThrowError(
        code("NOT_OWNER"),
      );
    });

    it("removes the party once a queue transition drops every ghost member", () => {
      const p = create("r", { settings: { queue: "ARAM", scheduledAt: LATER } });
      const updated = reg.updateSettings("r", p.id, "c1", { queue: "SOLO" }, NOW);
      expect(updated).toBeNull();
      expect(reg.roomDTO("r", NOW, "c1").parties).toHaveLength(0);
      expect(reg.size()).toBe(0);
    });

    it("removes only the emptied party, keeping the room's other parties intact", () => {
      const p = create("r", { settings: { queue: "ARAM", scheduledAt: LATER } });
      create("r", { clientId: "other", positions: ["TOP"] });
      const updated = reg.updateSettings("r", p.id, "c1", { queue: "SOLO" }, NOW);
      expect(updated).toBeNull();
      expect(reg.roomDTO("r", NOW, "other").parties).toHaveLength(1);
      expect(reg.size()).toBe(1);
    });
  });

  describe("capacity limits", () => {
    it("throws ROOM_FULL once a room already has the max number of parties", () => {
      for (let i = 0; i < 30; i++) create("r", { clientId: `owner-${i}` });
      expect(() => create("r", { clientId: "one-too-many" })).toThrowError(code("ROOM_FULL"));
    });

    it("throws SERVER_BUSY once the room cap is hit and every room still has someone watching", () => {
      for (let i = 0; i < 500; i++) create(`room-${i}`, { clientId: `c-${i}` });
      expect(() => create("room-over-cap", { clientId: "late" })).toThrowError(code("SERVER_BUSY"));
    });

    it("requires a time on create — settings without scheduledAt are rejected", () => {
      expect(() => reg.createParty("r", { clientId: "c1", nickname: "A", positions: ["MID"], now: NOW })).toThrowError(
        code("INVALID_TIME"),
      );
      expect(reg.size()).toBe(0);
    });
  });

  describe("per-creator cap (one IP can't fill the server)", () => {
    beforeEach(() => {
      reg = new RoomRegistry({ maxPartiesPerCreator: 3 });
    });

    it("caps live parties per creator key across rooms, even with fresh identities", () => {
      for (let i = 0; i < 3; i++) create(`room-${i}`, { clientId: `fresh-${i}`, creatorKey: "203.0.113.1" });
      expect(() => create("room-x", { clientId: "fresh-x", creatorKey: "203.0.113.1" })).toThrowError(
        code("PARTY_LIMIT"),
      );
      // 다른 IP는 영향을 받지 않는다
      expect(() => create("room-x", { clientId: "other", creatorKey: "198.51.100.9" })).not.toThrow();
    });

    it("frees a slot when one of the creator's parties expires", () => {
      create("a", { creatorKey: "ip", settings: { queue: "SOLO", scheduledAt: NOW + HOUR } });
      create("b", { creatorKey: "ip" });
      create("c", { creatorKey: "ip" });
      expect(() => create("d", { creatorKey: "ip", now: NOW + HOUR })).not.toThrow();
    });

    it("frees a slot when one of the creator's parties empties out", () => {
      const first = create("a", { creatorKey: "ip" });
      create("b", { creatorKey: "ip" });
      create("c", { creatorKey: "ip" });
      reg.leave("a", first.id, "c1", NOW);
      expect(() => create("d", { creatorKey: "ip" })).not.toThrow();
    });

    it("falls back to the clientId as the key when no creatorKey is given", () => {
      for (let i = 0; i < 3; i++) create(`room-${i}`);
      expect(() => create("room-x")).toThrowError(code("PARTY_LIMIT"));
    });
  });

  describe("room cap — idle rooms make way instead of locking everyone out", () => {
    it("evicts a room nobody is watching to make space for a new one", () => {
      reg = new RoomRegistry({ maxRooms: 2, isRoomActive: (id) => id === "busy" });
      create("busy", { clientId: "a" });
      create("idle", { clientId: "b" });
      create("new", { clientId: "c" });
      expect(reg.roomDTO("idle", NOW, "b").parties).toHaveLength(0);
      expect(reg.roomDTO("busy", NOW, "a").parties).toHaveLength(1);
      expect(reg.roomDTO("new", NOW, "c").parties).toHaveLength(1);
    });

    it("evicts the idle room that has been quiet the longest", () => {
      reg = new RoomRegistry({ maxRooms: 2, isRoomActive: () => false });
      const a = create("quiet-a", { clientId: "a" });
      create("quiet-b", { clientId: "b" });
      reg.join("quiet-a", a.id, { clientId: "a2", nickname: "B", positions: ["TOP"], now: NOW }, NOW); // a가 더 최근
      create("new", { clientId: "c" });
      expect(reg.roomDTO("quiet-a", NOW, "a").parties).toHaveLength(1);
      expect(reg.roomDTO("quiet-b", NOW, "b").parties).toHaveLength(0);
    });

    it("sweeps expired parties from other rooms before deciding the server is full", () => {
      reg = new RoomRegistry({ maxRooms: 1 });
      create("old", { settings: { queue: "SOLO", scheduledAt: NOW + HOUR } });
      expect(() => create("new", { clientId: "c2", now: NOW + HOUR })).not.toThrow();
    });

    it("never evicts anything when the new party itself is invalid", () => {
      reg = new RoomRegistry({ maxRooms: 1, isRoomActive: () => false });
      create("keep");
      expect(() => create("other", { clientId: "c2", nickname: "" })).toThrowError(code("INVALID_NICKNAME"));
      expect(reg.roomDTO("keep", NOW, "c1").parties).toHaveLength(1);
    });
  });

  describe("expiry cleanup", () => {
    it("keeps still-live parties when only some in the room expire", () => {
      create("r", { clientId: "keeps-going" });
      create("r", { clientId: "expires-soon", settings: { queue: "SOLO", scheduledAt: NOW + HOUR } });
      const dto = reg.roomDTO("r", NOW + HOUR, "keeps-going");
      expect(dto.parties).toHaveLength(1);
      expect(reg.size()).toBe(1);
    });
  });
});
