import { describe, expect, it } from "vitest";
import { closeLobby, joinRoom, kickPlayer, leaveRoom } from "../../src/domain/game/lobby.js";
import { closeQuestion } from "../../src/domain/game/gameFlow.js";
import { makeLobby, makeRoom, makeStartedRoom, T0, withPlayer } from "./fixtures.js";

const input = (nickname: string, playerId = "p1") => ({ playerId, token: `t-${playerId}`, nickname, now: T0 });

describe("joinRoom", () => {
  it("une al jugador y asigna joinOrder creciente", () => {
    const first = joinRoom(makeRoom(), input("Ana", "p1"));
    if (!first.ok) throw new Error("expected ok");
    const second = joinRoom(first.room, input("Beto", "p2"));
    if (!second.ok) throw new Error("expected ok");
    expect(first.player.joinOrder).toBe(1);
    expect(second.player.joinOrder).toBe(2);
    expect(second.room.players.map((p) => p.nickname)).toEqual(["Ana", "Beto"]);
  });

  it("guarda el apodo normalizado y su clave", () => {
    const result = joinRoom(makeRoom(), input("  Ana "));
    if (!result.ok) throw new Error("expected ok");
    expect(result.player.nickname).toBe("Ana");
    expect(result.player.nicknameKey).toBe("ana");
  });

  it("rechaza un apodo inválido", () => {
    expect(joinRoom(makeRoom(), input("a"))).toEqual({ ok: false, code: "NICKNAME_INVALID" });
  });

  it("rechaza un apodo repetido sin distinguir mayúsculas (FA5)", () => {
    const room = withPlayer(makeRoom(), "p1", "Ana");
    expect(joinRoom(room, input("ANA ", "p2"))).toEqual({ ok: false, code: "NICKNAME_TAKEN" });
  });

  it("rechaza con la sala llena (FA6)", () => {
    const room = withPlayer(withPlayer(makeRoom({ maxPlayers: 2 }), "p1", "Ana"), "p2", "Beto");
    expect(joinRoom(room, input("Carla", "p3"))).toEqual({ ok: false, code: "ROOM_FULL" });
  });

  it("rechaza con la partida comenzada (FA2)", () => {
    expect(joinRoom(makeStartedRoom(1), input("Nuevo", "p9"))).toEqual({
      ok: false,
      code: "GAME_ALREADY_STARTED",
    });
  });

  it("valida la fase antes que el apodo", () => {
    expect(joinRoom(makeStartedRoom(1), input("a", "p9"))).toEqual({
      ok: false,
      code: "GAME_ALREADY_STARTED",
    });
  });

  it("no muta la sala original", () => {
    const room = makeLobby(1);
    const snapshot = structuredClone(room);
    joinRoom(room, input("Nuevo", "p9"));
    expect(room).toEqual(snapshot);
  });
});

describe("kickPlayer (HU-4.5)", () => {
  it("expulsa al jugador, libera el apodo y permite reingreso con el mismo apodo", () => {
    const room = withPlayer(withPlayer(makeRoom(), "p1", "Ana"), "p2", "Beto");
    const snapshot = structuredClone(room);

    const kicked = kickPlayer(room, "p1");
    if (!kicked.ok) throw new Error("expected ok");
    expect(kicked.kicked?.id).toBe("p1");
    expect(kicked.room.players.map((p) => p.id)).toEqual(["p2"]);
    expect(room).toEqual(snapshot);

    const rejoined = joinRoom(kicked.room, input("Ana", "p3"));
    expect(rejoined.ok).toBe(true);
  });

  it("es idempotente si el jugador ya salió o nunca estuvo (FA2, FA4)", () => {
    const room = makeLobby(2);
    const result = kickPlayer(room, "missing");
    expect(result).toEqual({ ok: true, room, kicked: null });
  });

  it("rechaza expulsar cuando la partida ya comenzó (FA3)", () => {
    const started = makeStartedRoom(2);
    expect(kickPlayer(started, "p1")).toEqual({ ok: false, code: "GAME_ALREADY_STARTED" });
  });
});

describe("leaveRoom (HU-5.3)", () => {
  it("desvincula al jugador en lobby y libera su apodo de inmediato", () => {
    const room = withPlayer(withPlayer(makeRoom(), "p1", "Ana"), "p2", "Beto");
    const snapshot = structuredClone(room);

    const left = leaveRoom(room, "p1");
    if (!left.ok) throw new Error("expected ok");
    expect(left.left?.id).toBe("p1");
    expect(left.room.players.map((p) => p.id)).toEqual(["p2"]);
    expect(room).toEqual(snapshot);

    const rejoined = joinRoom(left.room, input("Ana", "p3"));
    expect(rejoined.ok).toBe(true);
  });

  it("no falla si la sala ya cerró o el jugador ya no está (FA2)", () => {
    const closed = { ...makeLobby(1), phase: "closed" as const };
    expect(leaveRoom(closed, "p1")).toEqual({ ok: true, room: closed, left: null });

    const lobby = makeLobby(1);
    expect(leaveRoom(lobby, "missing")).toEqual({ ok: true, room: lobby, left: null });
  });

  it("rechaza salir cuando la partida ya comenzó (FA1)", () => {
    expect(leaveRoom(makeStartedRoom(2), "p1")).toEqual({ ok: false, code: "GAME_ALREADY_STARTED" });
  });
});

describe("closeLobby (HU-4.7)", () => {
  it("cambia la fase a closed sin mutar la sala original", () => {
    const room = makeLobby(2);
    const snapshot = structuredClone(room);

    const result = closeLobby(room);
    if (!result.ok) throw new Error("expected ok");
    expect(result.closedNow).toBe(true);
    expect(result.room.phase).toBe("closed");
    expect(room).toEqual(snapshot);
  });

  it("es idempotente si la sala ya estaba cerrada (FA3)", () => {
    const closed = { ...makeLobby(1), phase: "closed" as const };
    expect(closeLobby(closed)).toEqual({ ok: true, room: closed, closedNow: false });
  });

  it("rechaza cerrar en fases question, reveal o final (FA2)", () => {
    const started = makeStartedRoom(1);
    expect(closeLobby(started)).toEqual({ ok: false, code: "GAME_ALREADY_STARTED" });

    const revealed = closeQuestion(started, 0, T0 + 10_000).room;
    expect(closeLobby(revealed)).toEqual({ ok: false, code: "GAME_ALREADY_STARTED" });

    const finalRoom = { ...revealed, phase: "final" as const };
    expect(closeLobby(finalRoom)).toEqual({ ok: false, code: "GAME_ALREADY_STARTED" });
  });
});
