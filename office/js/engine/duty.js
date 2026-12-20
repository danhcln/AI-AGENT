// Chuyển từ Hermes Virtual Office (MIT) src/lib/office/duty.ts @ 1d23350d7df734b551bea52167d02aeaf23158e2
// bằng scripts/port-engine.mjs (bỏ kiểu TypeScript, đổi import). Xem THIRD_PARTY_NOTICES.md.
export const CHAT_LIVE_MS = 120_000;
export const CRON_WINDOW_MS = 120_000;
export function dutyOf(i) {
    if (i.inMeeting) return 'meeting';
    if (i.isDummy || !i.hasDesk) return 'idle';
    if (i.a2aPeer) return 'a2a';
    if (i.status === 'working' || i.status === 'blocked') return 'desk';
    if (i.chatLive) return 'desk';
    if (i.status === 'review') return 'review';
    if (i.cronLive && i.status === 'idle') return 'desk';
    return 'idle';
}
export function chatLiveAgents(sessions, inFlight, now) {
    const out = new Set(inFlight);
    for (const s of sessions){
        const at = Date.parse(s.updatedAt);
        if (Number.isFinite(at) && now - at >= 0 && now - at < CHAT_LIVE_MS) out.add(s.agent);
    }
    return [
        ...out
    ].sort();
}
export function cronPulse(jobs, now) {
    let best = null;
    for (const j of jobs){
        if (j.noAgent || !j.lastRunAt) continue;
        const at = Date.parse(j.lastRunAt);
        if (!Number.isFinite(at)) continue;
        const ago = now - at;
        if (ago < 0 || ago >= CRON_WINDOW_MS) continue;
        if (!best || ago / 1000 < best.agoSec) best = {
            name: j.name,
            at: j.lastRunAt,
            agoSec: Math.floor(ago / 1000)
        };
    }
    return best;
}
export function a2aTarget(ownDesk, peerDesk, peerIsSelf) {
    if (peerDesk !== null && !peerIsSelf) return {
        deskIndex: peerDesk,
        visit: true
    };
    if (ownDesk !== null) return {
        deskIndex: ownDesk,
        visit: false
    };
    return null;
}
