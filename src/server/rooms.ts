import {
  createParty,
  joinParty,
  leaveParty,
  updateSettings,
  isExpired,
  MAX_PARTY,
  type Party,
  type SettingsPatch,
  type JoinInput,
} from "../domain/party";
import { DomainError } from "../domain/errors";

export interface MemberDTO {
  nickname: string;
  positions: string[];
  /** 보는 사람 자신의 멤버 항목인지. 다른 사람의 신원은 어떤 형태로도 DTO에 싣지 않는다 —
   *  같은 라인을 여러 명이 공유할 수 있어 "내 칩"을 정확히 가리키려면 항목별 표시가 필요하다. */
  mine: boolean;
}

export interface PartyDTO {
  id: string;
  settings: { tier: string; queue: string; scheduledAt: number };
  members: MemberDTO[];
  count: number;
  capacity: number;
  /** 보는 사람이 이 파티의 방장인지. 설정 편집 UI 노출 여부에 쓴다. */
  isOwner: boolean;
}

export interface RoomDTO {
  roomId: string;
  parties: PartyDTO[];
  now: number;
}

export interface CreateInput {
  clientId: string;
  nickname: string;
  positions?: unknown;
  settings?: SettingsPatch;
  /** 만든 사람의 접속 IP 키(client-ip). 신원은 접속마다 새로 받을 수 있어 IP로 개수를 센다. 없으면 clientId. */
  creatorKey?: string;
  now: number;
}

export interface RegistryOptions {
  /** 동시에 들고 있을 방 수. 닿으면 아무도 보고 있지 않은 방부터 비운다. */
  maxRooms?: number;
  maxPartiesPerRoom?: number;
  /** 한 IP가 동시에 살려 둘 수 있는 파티 수(여러 방 합산). */
  maxPartiesPerCreator?: number;
  /** 지금 이 방에 접속해 있는 사람이 있는지. 게이트웨이가 Socket.IO 룸 정보로 알려 준다. */
  isRoomActive?: (roomId: string) => boolean;
}

export const DEFAULT_REGISTRY_LIMITS = { maxRooms: 500, maxPartiesPerRoom: 30, maxPartiesPerCreator: 10 } as const;

/**
 * 방마다 파티 리스트를 들고 있는 인메모리 저장소.
 * `rooms`의 순서는 '최근 활동 순'이다(활동이 있으면 맨 뒤로) — 맨 앞이 가장 오래 조용한 방.
 */
export class RoomRegistry {
  private readonly rooms = new Map<string, Party[]>();
  /** partyId → 만든 사람 IP 키. 파티가 사라지면 store()가 같이 지운다. */
  private readonly creators = new Map<string, string>();
  private readonly maxRooms: number;
  private readonly maxPartiesPerRoom: number;
  private readonly maxPartiesPerCreator: number;
  private readonly isRoomActive: (roomId: string) => boolean;
  private seq = 0;

  constructor(options: RegistryOptions = {}) {
    this.maxRooms = options.maxRooms ?? DEFAULT_REGISTRY_LIMITS.maxRooms;
    this.maxPartiesPerRoom = options.maxPartiesPerRoom ?? DEFAULT_REGISTRY_LIMITS.maxPartiesPerRoom;
    this.maxPartiesPerCreator = options.maxPartiesPerCreator ?? DEFAULT_REGISTRY_LIMITS.maxPartiesPerCreator;
    // 알려 주는 쪽이 없으면 모든 방을 '보는 중'으로 본다 — 아무것도 비우지 않는 안전한 기본값.
    this.isRoomActive = options.isRoomActive ?? (() => true);
  }

  private nextPartyId(): string {
    this.seq += 1;
    return `party-${this.seq}`;
  }

  /**
   * 방의 파티 리스트를 바꾸는 유일한 통로. 사라진 파티의 만든 사람 기록도 함께 지우고,
   * 사용자 활동(touch)이면 방을 '최근 활동' 쪽으로 옮긴다. 빈 방은 메모리에서 제거.
   */
  private store(roomId: string, next: Party[], touch: boolean): void {
    const kept = new Set(next.map((p) => p.id));
    for (const p of this.rooms.get(roomId) ?? []) {
      if (!kept.has(p.id)) this.creators.delete(p.id);
    }
    if (next.length === 0) {
      this.rooms.delete(roomId);
      return;
    }
    if (touch) this.rooms.delete(roomId);
    this.rooms.set(roomId, next);
  }

  /** 만료된 파티를 걷어낸 현재 리스트(만료 정리는 활동으로 치지 않는다). */
  private live(roomId: string, now: number): Party[] {
    const list = this.rooms.get(roomId);
    if (!list) return [];
    const kept = list.filter((p) => !isExpired(p, now));
    if (kept.length !== list.length) this.store(roomId, kept, false);
    return kept;
  }

  /** 모든 방의 만료 파티를 정리한다. 방 수·IP별 개수를 세기 전에 부른다. */
  private sweepExpired(now: number): void {
    for (const roomId of [...this.rooms.keys()]) this.live(roomId, now);
  }

  private partiesBy(creatorKey: string): number {
    let count = 0;
    for (const key of this.creators.values()) if (key === creatorKey) count += 1;
    return count;
  }

  /** 새 방이 들어갈 자리를 만든다: 한도에 닿았으면 아무도 안 보는 방 중 가장 오래 조용한 방을 비운다. */
  private makeRoomFor(roomId: string): void {
    if (this.rooms.has(roomId) || this.rooms.size < this.maxRooms) return;
    for (const candidate of this.rooms.keys()) {
      if (!this.isRoomActive(candidate)) {
        this.store(candidate, [], false);
        return;
      }
    }
    throw new DomainError("SERVER_BUSY", "지금은 열린 방이 너무 많습니다. 잠시 후 다시 시도하세요.");
  }

  parties(roomId: string, now: number): Party[] {
    return this.live(roomId, now);
  }

  createParty(roomId: string, input: CreateInput): Party {
    this.sweepExpired(input.now);
    const list = this.live(roomId, input.now);
    if (list.length >= this.maxPartiesPerRoom) {
      throw new DomainError("ROOM_FULL", `방당 파티는 최대 ${this.maxPartiesPerRoom}개까지입니다.`);
    }
    const creatorKey = input.creatorKey ?? input.clientId;
    if (this.partiesBy(creatorKey) >= this.maxPartiesPerCreator) {
      throw new DomainError("PARTY_LIMIT", `동시에 열어 둘 수 있는 파티는 최대 ${this.maxPartiesPerCreator}개입니다.`);
    }
    const created = createParty(this.nextPartyId(), input.settings ?? {}, input.now, input.clientId);
    // 만든 사람이 첫 멤버로 들어간다(빈 파티가 리스트에 남지 않도록).
    const withCreator = joinParty(created, {
      clientId: input.clientId,
      nickname: input.nickname,
      positions: input.positions,
      now: input.now,
    });
    // 입력 검증이 모두 끝난 뒤에만 다른 방을 비운다 — 잘못된 요청이 남의 방을 지우지 못하게.
    this.makeRoomFor(roomId);
    this.store(roomId, [...list, withCreator], true);
    this.creators.set(withCreator.id, creatorKey);
    return withCreator;
  }

  join(roomId: string, partyId: string, input: JoinInput, now: number): Party {
    const list = this.live(roomId, now);
    const party = list.find((p) => p.id === partyId);
    if (!party) throw new DomainError("PARTY_NOT_FOUND", "파티를 찾을 수 없습니다.");
    const updated = joinParty(party, input);
    this.store(roomId, list.map((p) => (p.id === partyId ? updated : p)), true);
    return updated;
  }

  leave(roomId: string, partyId: string, clientId: string, now: number): void {
    const list = this.live(roomId, now);
    const party = list.find((p) => p.id === partyId);
    if (!party) return;
    const updated = leaveParty(party, clientId);
    const next =
      updated.members.length === 0
        ? list.filter((p) => p.id !== partyId)
        : list.map((p) => (p.id === partyId ? updated : p));
    this.store(roomId, next, true);
  }

  /** 방장(ownerId)만 설정을 바꿀 수 있다. 큐 전환으로 파티가 비면(유령 인원 정리) 목록에서 제거한다. */
  updateSettings(roomId: string, partyId: string, callerId: string, patch: SettingsPatch, now: number): Party | null {
    const list = this.live(roomId, now);
    const party = list.find((p) => p.id === partyId);
    if (!party) throw new DomainError("PARTY_NOT_FOUND", "파티를 찾을 수 없습니다.");
    if (party.ownerId !== callerId) {
      throw new DomainError("NOT_OWNER", "방장만 설정을 바꿀 수 있습니다.");
    }
    const updated = updateSettings(party, patch, now);
    if (updated.members.length === 0) {
      this.store(roomId, list.filter((p) => p.id !== partyId), true);
      return null;
    }
    this.store(roomId, list.map((p) => (p.id === partyId ? updated : p)), true);
    return updated;
  }

  roomDTO(roomId: string, now: number, viewerId: string): RoomDTO {
    return { roomId, parties: this.live(roomId, now).map((p) => toPartyDTO(p, viewerId)), now };
  }

  size(): number {
    return this.rooms.size;
  }

  remove(roomId: string): void {
    this.store(roomId, [], false);
  }

  /** 가장 이른 미래 예정 시각(만료 타이머용). 없으면 null. */
  nextExpiry(roomId: string, now: number): number | null {
    const times = this.live(roomId, now)
      .map((p) => p.settings.scheduledAt)
      .filter((t) => t > now);
    return times.length ? Math.min(...times) : null;
  }
}

function toMemberDTO(m: { clientId: string; nickname: string; positions: readonly string[] }, viewerId: string): MemberDTO {
  return { nickname: m.nickname, positions: [...m.positions], mine: m.clientId === viewerId };
}

function toPartyDTO(p: Party, viewerId: string): PartyDTO {
  return {
    id: p.id,
    settings: { tier: p.settings.tier, queue: p.settings.queue, scheduledAt: p.settings.scheduledAt },
    members: p.members.map((m) => toMemberDTO(m, viewerId)),
    count: p.members.length,
    capacity: MAX_PARTY,
    isOwner: p.ownerId === viewerId,
  };
}
