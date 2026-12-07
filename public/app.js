/* 롤 매칭방 client — 파티 목록/상세, 라인 다중 선택 참가, 실시간 저장, 반응형. */
(() => {
  "use strict";

  const MAX = 5;
  const MAX_AHEAD_MS = 7 * 24 * 60 * 60 * 1000; // 예정 시간 상한(7일) — 서버와 같은 값
  const LANES = [
    { key: "TOP", label: "탑" },
    { key: "JGL", label: "정글" },
    { key: "MID", label: "미드" },
    { key: "ADC", label: "원딜" },
    { key: "SUP", label: "서폿" },
  ];
  const QUEUES = [
    ["NORMAL", "일반게임"],
    ["ARAM", "칼바람"],
    ["SOLO", "솔로랭크"],
    ["FLEX", "자유랭크"],
    ["FLEX5", "5인 자유랭"],
    ["OTHER", "기타"],
  ];
  const TIERS = [
    ["ANY", "상관없음"],
    ["IRON", "아이언"],
    ["BRONZE", "브론즈"],
    ["SILVER", "실버"],
    ["GOLD", "골드"],
    ["PLATINUM", "플래티넘"],
    ["EMERALD", "에메랄드"],
    ["DIAMOND", "다이아"],
    ["MASTER", "마스터"],
    ["GRANDMASTER", "그마"],
    ["CHALLENGER", "챌린저"],
  ];

  const $ = (id) => document.getElementById(id);
  const laneLabel = (k) => (LANES.find((l) => l.key === k) || {}).label || k;
  const queueLabel = (q) => (QUEUES.find((x) => x[0] === q) || [])[1] || q;
  const tierLabel = (t) => (TIERS.find((x) => x[0] === t) || [])[1] || t;
  const usesPositions = (q) => q !== "ARAM";
  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  // 연도 없이 월/일 + 오전·오후 시:분 (예: 7/9 오후 8:30)
  function fmtWhen(ms) {
    const d = new Date(ms);
    const h = d.getHours();
    const ampm = h < 12 ? "오전" : "오후";
    const h12 = h % 12 === 0 ? 12 : h % 12;
    return `${d.getMonth() + 1}/${d.getDate()} ${ampm} ${h12}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
  function toLocalInput(ms) {
    const d = new Date(ms - new Date(ms).getTimezoneOffset() * 60000);
    return d.toISOString().slice(0, 16);
  }
  function fromLocalInput(v) {
    if (!v) return null;
    const t = new Date(v).getTime();
    return Number.isFinite(t) ? t : null;
  }
  function setTimeBounds(input) {
    const base = Date.now();
    input.min = toLocalInput(base);
    input.max = toLocalInput(base + MAX_AHEAD_MS);
  }
  // 비면 null, 위반이면 false, 유효하면 ms
  function readTimeFrom(input) {
    const raw = input.value;
    if (!raw) return null;
    if (typeof input.checkValidity === "function" && !input.checkValidity()) {
      toast("시간이 올바르지 않아요 (지금~7일 이내)");
      return false;
    }
    const at = fromLocalInput(raw);
    if (at === null) {
      toast("시간 형식이 올바르지 않아요");
      return false;
    }
    if (at <= Date.now()) {
      toast("미래 시각을 선택하세요");
      return false;
    }
    if (at > Date.now() + MAX_AHEAD_MS) {
      toast("너무 먼 시간이에요 (7일 이내로)");
      return false;
    }
    return at;
  }

  // 세션 토큰(브라우저 로컬 저장) — 신원은 서버가 서명해 발급한다. 클라이언트는 값을 그대로
  // 저장했다 재접속 때 제시할 뿐, 신원 자체를 자칭할 수 없다(위조 방지는 서버 HMAC 검증).
  const SESSION_KEY = "lolmatch:session";
  const getSessionToken = () => localStorage.getItem(SESSION_KEY) || undefined;
  const saveSessionToken = (token) => {
    if (token) localStorage.setItem(SESSION_KEY, token);
  };

  function shortCode() {
    const abc = "abcdefghijkmnpqrstuvwxyz23456789";
    let out = "";
    for (let i = 0; i < 6; i++) out += abc[Math.floor(Math.random() * abc.length)];
    return out;
  }
  function currentRoom() {
    const url = new URL(location.href);
    let r = url.searchParams.get("room");
    if (!r) {
      // 맨 URL 접속이면 마지막에 쓰던 방으로 복귀(없으면 새 방 생성)
      r = localStorage.getItem("lolmatch:room") || shortCode();
      url.searchParams.set("room", r);
      history.replaceState(null, "", url);
    }
    localStorage.setItem("lolmatch:room", r);
    return r;
  }
  const room = currentRoom();

  // 요소
  const nickInput = $("nick");
  const listView = $("view-list");
  const detailView = $("view-detail");
  const partyList = $("party-list");
  const emptyMsg = $("empty");
  const rosterEl = $("detail-roster");
  const deadlineEl = $("deadline");
  const leaveBtn = $("leave");
  const toastEl = $("toast");
  const joinPanel = $("join-panel");
  const settingsEl = $("detail-settings");
  const settingsHint = $("settings-hint");
  const dQueue = $("d-queue");
  const dTier = $("d-tier");
  const dTime = $("d-time");

  nickInput.value = localStorage.getItem("lolmatch:nick") || "";
  nickInput.addEventListener("input", () => localStorage.setItem("lolmatch:nick", nickInput.value.trim()));
  const nick = () => nickInput.value.trim();
  function requireNick() {
    if (nick()) return true;
    toast("닉네임을 먼저 입력하세요");
    nickInput.focus();
    return false;
  }

  // 셀렉트 옵션
  function fillSelect(el, pairs) {
    el.innerHTML = pairs.map(([v, l]) => `<option value="${v}">${l}</option>`).join("");
  }
  fillSelect($("c-queue"), QUEUES);
  fillSelect($("c-tier"), TIERS);
  fillSelect(dQueue, QUEUES);
  fillSelect(dTier, TIERS);
  $("c-queue").value = "SOLO";
  $("c-tier").value = "ANY";
  setTimeBounds($("c-time"));
  setTimeBounds(dTime);

  // 라인 다중 선택 토글
  const createSel = new Set();
  const detailSel = new Set();
  let panelPartyId = null;

  function buildLaneToggles(container) {
    container.innerHTML =
      LANES.map((l) => `<button type="button" class="lane-toggle" data-lane="${l.key}">${l.label}</button>`).join("") +
      `<button type="button" class="lane-toggle lane-toggle--all" data-lane="ALL">ALL</button>`;
  }
  function paintLaneToggles(container, sel) {
    const all = LANES.every((l) => sel.has(l.key));
    container.querySelectorAll("[data-lane]").forEach((b) => {
      const lane = b.getAttribute("data-lane");
      b.classList.toggle("on", lane === "ALL" ? all : sel.has(lane));
    });
  }
  function setSel(sel, arr) {
    sel.clear();
    arr.forEach((x) => sel.add(x));
  }
  function wireLanePick(container, sel) {
    container.addEventListener("click", (e) => {
      const b = e.target.closest("[data-lane]");
      if (!b) return;
      const lane = b.getAttribute("data-lane");
      if (lane === "ALL") {
        if (LANES.every((l) => sel.has(l.key))) sel.clear();
        else LANES.forEach((l) => sel.add(l.key));
      } else if (sel.has(lane)) {
        sel.delete(lane);
      } else {
        sel.add(lane);
      }
      paintLaneToggles(container, sel);
    });
  }
  buildLaneToggles($("c-lanes"));
  buildLaneToggles($("d-lanes"));
  wireLanePick($("c-lanes"), createSel);
  wireLanePick($("d-lanes"), detailSel);

  // 상태 & 뷰
  let state = { parties: [] };
  let view = { name: "list" };
  let pendingEnter = false;
  history.replaceState({ name: "list" }, "");

  function enterParty(id) {
    view = { name: "detail", partyId: id };
    history.pushState(view, "");
    render();
  }
  window.addEventListener("popstate", (e) => {
    view = e.state && e.state.name === "detail" ? { name: "detail", partyId: e.state.partyId } : { name: "list" };
    if (view.name !== "detail") panelPartyId = null;
    render();
  });
  $("back").addEventListener("click", () => history.back());

  // 소켓 — auth는 콜백 형태로 줘서 재접속마다 최신 저장 토큰을 다시 읽어 보낸다.
  const socket = io({ auth: (cb) => cb({ token: getSessionToken() }) });
  const conn = $("conn");
  socket.on("connect", () => {
    conn.textContent = "실시간";
    conn.dataset.on = "1";
    socket.emit("join", { roomId: room });
  });
  socket.on("disconnect", () => {
    conn.textContent = "연결 끊김";
    conn.dataset.on = "0";
  });
  // 서버가 접속을 거절하면 사유가 err.message로 온다(이때는 자동 재접속하지 않음).
  const CONNECT_REFUSED = {
    TOO_MANY_CONNECTIONS: "같은 인터넷에서 연결이 너무 많아요. 다른 탭을 닫고 새로고침하세요",
    RATE_LIMITED: "접속 시도가 너무 잦아요. 잠시 후 새로고침하세요",
  };
  let retryTimer = null;
  socket.on("connect_error", (err) => {
    conn.textContent = "연결 실패";
    conn.dataset.on = "0";
    const refused = CONNECT_REFUSED[err && err.message];
    toast(refused || "실시간 서버에 연결하지 못했어요. 잠시 후 다시 시도하세요");
    // 거절은 자동 재접속이 꺼지므로 잠시 뒤 직접 다시 시도한다(같은 IP의 다른 연결이 끊기면 풀린다).
    if (refused && !retryTimer) {
      retryTimer = setTimeout(() => {
        retryTimer = null;
        socket.connect();
      }, 15000 + Math.random() * 15000);
    }
  });
  socket.on("session:token", (payload) => saveSessionToken(payload && payload.token));
  socket.on("room:state", (dto) => {
    state = dto || { parties: [] };
    if (pendingEnter) {
      const mine = [...state.parties].reverse().find((p) => p.members.some((m) => m.mine));
      if (mine) {
        pendingEnter = false;
        enterParty(mine.id);
        return;
      }
    }
    render();
  });
  socket.on("party:error", (e) => {
    pendingEnter = false;
    toast(errText(e));
  });

  function errText(e) {
    const map = {
      PARTY_FULL: "파티가 가득 찼어요 (최대 5명)",
      ROOM_FULL: "이 방은 파티가 꽉 찼어요 (최대 30개)",
      PARTY_LIMIT: "동시에 열어 둘 수 있는 파티 수를 넘었어요. 끝난 파티를 나간 뒤 다시 만드세요",
      SERVER_BUSY: "지금은 열린 방이 너무 많아요. 잠시 후 다시 시도하세요",
      PARTY_NOT_FOUND: "파티를 찾을 수 없어요",
      INVALID_NICKNAME: "닉네임은 1~16자여야 해요",
      INVALID_POSITION: "라인을 하나 이상 선택하세요",
      INVALID_TIME: "시간이 올바르지 않아요",
      INVALID_TIER: "티어 값이 올바르지 않아요",
      INVALID_QUEUE: "큐 값이 올바르지 않아요",
      NOT_OWNER: "방장만 설정을 바꿀 수 있어요",
      RATE_LIMITED: "요청이 너무 많아요. 잠시 후 다시 시도하세요",
      NO_CLIENT: "브라우저 정보를 읽지 못했어요",
      NO_ROOM: "방 정보가 없어요",
    };
    return (e && map[e.code]) || (e && e.message) || "요청을 처리하지 못했어요";
  }

  const myMember = (p) => p.members.find((m) => m.mine) || null;

  // 렌더
  function render() {
    $("roomcode").textContent = room;
    const parties = state.parties || [];
    if (view.name === "detail" && !parties.some((p) => p.id === view.partyId)) {
      view = { name: "list" };
      panelPartyId = null;
      history.replaceState(view, "");
      toast("파티가 종료되었어요");
    }
    listView.hidden = view.name !== "list";
    detailView.hidden = view.name !== "detail";
    if (view.name === "list") renderList(parties);
    else renderDetail(parties.find((p) => p.id === view.partyId));
  }

  function memberPreview(p) {
    if (!p.members.length) return "비어 있음";
    return p.members
      .map((m) => (m.positions.length ? `${m.positions.map(laneLabel).join("/")} ${esc(m.nickname)}` : esc(m.nickname)))
      .join(" · ");
  }

  const membersIn = (p, lane) => p.members.filter((m) => m.positions.includes(lane));
  const slotClass = (members) => (members.some((m) => m.mine) ? "is-mine" : members.length ? "is-on" : "");

  // 파티 카드의 다섯 칸 슬롯: 라인 큐는 라인별 충원 여부, 칼바람은 인원수만큼 칸을 채운다.
  function slotStrip(p) {
    if (!usesPositions(p.settings.queue)) {
      const cells = Array.from({ length: MAX }, (_, i) => {
        const m = p.members[i];
        return `<span class="slot ${m ? slotClass([m]) : ""}"></span>`;
      });
      return `<span class="slots" aria-hidden="true">${cells.join("")}</span>`;
    }
    const open = [];
    const cells = LANES.map((l) => {
      const here = membersIn(p, l.key);
      if (!here.length) open.push(l.label);
      return `<span class="slot ${slotClass(here)}">${l.label}</span>`;
    });
    const srText = open.length ? `빈 라인 ${open.join(", ")}` : "모든 라인 충원";
    return `<span class="slots" aria-hidden="true">${cells.join("")}</span><span class="sr-only">${srText}</span>`;
  }

  function renderList(parties) {
    $("party-count").textContent = String(parties.length);
    emptyMsg.hidden = parties.length > 0;
    partyList.innerHTML = parties
      .map((p) => {
        const when = p.settings.scheduledAt ? fmtWhen(p.settings.scheduledAt) : "시간 미정";
        const full = p.count >= MAX;
        return `
        <li class="party">
          <button class="party__open" data-open="${esc(p.id)}" type="button">
            <span class="party__top">
              <span class="q q--${esc(p.settings.queue)}">${esc(queueLabel(p.settings.queue))}</span>
              <span class="tier">${esc(tierLabel(p.settings.tier))}</span>
              <span class="party__when">${when}</span>
            </span>
            <span class="party__strip">
              ${slotStrip(p)}
              <span class="party__count ${full ? "is-full" : ""}"><b>${p.count}</b>/${MAX}</span>
            </span>
            <span class="party__who">${memberPreview(p)}</span>
          </button>
        </li>`;
      })
      .join("");
  }

  function renderDetail(p) {
    if (!p) return;
    const positional = usesPositions(p.settings.queue);
    const me = myMember(p);

    $("detail-meta").innerHTML =
      `<span class="q q--${esc(p.settings.queue)}">${esc(queueLabel(p.settings.queue))}</span>` +
      `<span class="tier">${esc(tierLabel(p.settings.tier))}</span>`;
    setIfIdle(dQueue, p.settings.queue);
    setIfIdle(dTier, p.settings.tier);
    setTimeBounds(dTime);
    if (document.activeElement !== dTime) dTime.value = p.settings.scheduledAt ? toLocalInput(p.settings.scheduledAt) : "";

    // 설정 편집은 방장만: 방장이 아니면 입력을 잠그고 안내 문구를 보여준다.
    settingsEl.dataset.owner = p.isOwner ? "1" : "0";
    dQueue.disabled = !p.isOwner;
    dTier.disabled = !p.isOwner;
    dTime.disabled = !p.isOwner;
    settingsHint.hidden = p.isOwner;

    if (p.settings.scheduledAt) {
      deadlineEl.hidden = false;
      deadlineEl.textContent = `${fmtWhen(p.settings.scheduledAt)}까지 모집`;
    } else {
      deadlineEl.hidden = true;
    }

    // 참가 패널: 이 파티에 처음 들어왔을 때만 내 현재 선택으로 초기화(편집 중 덮어쓰기 방지)
    if (panelPartyId !== p.id) {
      panelPartyId = p.id;
      setSel(detailSel, me ? me.positions : []);
    }
    const full = p.count >= MAX && !me;
    $("d-lanes").hidden = !positional;
    $("join-label").hidden = !positional;
    paintLaneToggles($("d-lanes"), detailSel);
    const goBtn = $("join-go");
    if (positional) {
      goBtn.textContent = me ? "내 라인 저장" : "참가하기";
      goBtn.disabled = full;
    } else {
      goBtn.textContent = me ? "참가 완료" : "참가하기";
      goBtn.disabled = full || Boolean(me);
    }
    joinPanel.dataset.full = full ? "1" : "0";

    rosterEl.innerHTML = positional ? laneRoster(p) : aramRoster(p);
    $("detail-filled").textContent = String(p.count);
    leaveBtn.hidden = !me;
  }

  function laneRoster(p) {
    return LANES.map((l) => {
      const here = membersIn(p, l.key);
      const state = { "is-mine": "is-mine", "is-on": "is-filled" }[slotClass(here)] || "";
      const seats = here.length
        ? here.map((m) => chip(m, l.key)).join("")
        : '<span class="chip chip--ghost">비어 있음</span>';
      return `
      <div class="lane ${state}">
        <div class="lane__id">${l.label}</div>
        <div class="lane__seats">${seats}</div>
      </div>`;
    }).join("");
  }

  function aramRoster(p) {
    const seats = p.members
      .map((m) => (m.mine ? myChip(m.nickname, "aram") : `<span class="chip">${esc(m.nickname)}</span>`))
      .join("");
    return `<div class="aram"><div class="aram__seats">${seats || '<span class="chip chip--ghost">아직 아무도 없어요</span>'}</div></div>`;
  }

  function chip(m, lane) {
    return m.mine ? myChip(m.nickname, lane) : `<span class="chip">${esc(m.nickname)}</span>`;
  }
  function myChip(nickname, lane) {
    return `<button class="chip chip--mine" data-drop="${lane}" type="button" title="이 라인에서 빼기">${esc(nickname)} ✕</button>`;
  }

  function setIfIdle(sel, value) {
    if (document.activeElement !== sel) sel.value = value;
  }

  // 상세 상호작용
  rosterEl.addEventListener("click", (e) => {
    const p = state.parties.find((x) => x.id === view.partyId);
    if (!p) return;
    const dropEl = e.target.closest("[data-drop]");
    if (!dropEl) return;
    const me = myMember(p);
    if (!me) return;
    const lane = dropEl.getAttribute("data-drop");
    if (lane === "aram") {
      socket.emit("party:leave", { partyId: p.id });
      detailSel.clear();
      return;
    }
    const next = me.positions.filter((x) => x !== lane);
    setSel(detailSel, next);
    if (next.length === 0) socket.emit("party:leave", { partyId: p.id });
    else socket.emit("party:join", { partyId: p.id, nickname: nick() || me.nickname, positions: next });
  });

  $("join-go").addEventListener("click", () => {
    const p = state.parties.find((x) => x.id === view.partyId);
    if (!p || !requireNick()) return;
    const payload = { partyId: p.id, nickname: nick() };
    if (usesPositions(p.settings.queue)) {
      if (detailSel.size === 0) return toast("갈 라인을 선택하세요");
      payload.positions = [...detailSel];
    } else {
      payload.positions = [];
    }
    socket.emit("party:join", payload);
  });

  leaveBtn.addEventListener("click", () => {
    const p = state.parties.find((x) => x.id === view.partyId);
    if (p) {
      socket.emit("party:leave", { partyId: p.id });
      detailSel.clear();
    }
  });

  // 상세 설정 변경(방장만 — 입력 자체가 잠겨 있지만 서버도 다시 검증함)
  dQueue.addEventListener("change", (e) => socket.emit("party:settings", { partyId: view.partyId, queue: e.target.value }));
  dTier.addEventListener("change", (e) => socket.emit("party:settings", { partyId: view.partyId, tier: e.target.value }));
  dTime.addEventListener("change", (e) => {
    const at = readTimeFrom(e.target);
    if (at === false) return render();
    if (at === null) {
      toast("시간은 비울 수 없어요");
      return render();
    }
    socket.emit("party:settings", { partyId: view.partyId, scheduledAt: at });
  });

  // 시간 입력 달력 닫기(blur로 네이티브 픽커 닫음)
  document.querySelectorAll("[data-close]").forEach((b) => {
    b.addEventListener("click", () => {
      const el = document.getElementById(b.getAttribute("data-close"));
      if (el) el.blur();
    });
  });

  // 목록: 파티 열기
  partyList.addEventListener("click", (e) => {
    const openEl = e.target.closest("[data-open]");
    if (openEl) enterParty(openEl.getAttribute("data-open"));
  });

  // 새 파티 폼
  const createForm = $("create-form");
  const cQueue = $("c-queue");
  const cPosField = $("c-pos-field");
  function syncCreatePos() {
    cPosField.hidden = !usesPositions(cQueue.value);
  }
  cQueue.addEventListener("change", syncCreatePos);
  syncCreatePos();

  $("new-party").addEventListener("click", () => {
    createForm.hidden = !createForm.hidden;
    if (!createForm.hidden) {
      setTimeBounds($("c-time"));
      createSel.clear();
      paintLaneToggles($("c-lanes"), createSel);
      $("c-queue").focus();
    }
  });
  $("c-cancel").addEventListener("click", () => (createForm.hidden = true));
  createForm.addEventListener("submit", (e) => {
    e.preventDefault();
    if (!requireNick()) return;
    const queue = cQueue.value;
    const at = readTimeFrom($("c-time"));
    if (at === false) return;
    if (at === null) return toast("시간을 입력하세요");
    const payload = { nickname: nick(), queue, tier: $("c-tier").value, scheduledAt: at };
    if (usesPositions(queue)) {
      if (createSel.size === 0) return toast("갈 라인을 하나 이상 선택하세요");
      payload.positions = [...createSel];
    } else {
      payload.positions = [];
    }
    pendingEnter = true;
    socket.emit("party:create", payload);
    createForm.hidden = true;
    $("c-time").value = "";
  });

  // 방/링크
  $("newroom").addEventListener("click", () => {
    const url = new URL(location.href);
    url.searchParams.set("room", shortCode());
    location.href = url.toString();
  });
  $("copy").addEventListener("click", async () => {
    const link = location.href;
    try {
      await navigator.clipboard.writeText(link);
      toast("링크를 복사했어요");
    } catch {
      prompt("아래 링크를 복사하세요", link);
    }
  });

  // 토스트
  let toastTimer = null;
  function toast(msg) {
    toastEl.textContent = msg;
    toastEl.dataset.on = "1";
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => (toastEl.dataset.on = "0"), 2200);
  }

  render();
})();
