// Chuyển từ Hermes Virtual Office (MIT) src/lib/office/health.ts @ 1d23350d7df734b551bea52167d02aeaf23158e2
// bằng scripts/port-engine.mjs (bỏ kiểu TypeScript, đổi import). Xem THIRD_PARTY_NOTICES.md.
export const HEALTH_THRESHOLDS = {
    LOG_STALE_SEC: 900,
    ERR_WARN: 25,
    ERR_BAD: 80,
    SVR_WARN: 8,
    SVR_BAD: 30,
    COST_WARN: 400,
    COST_BAD: 1000,
    UNPRICED_WARN: 1
};
export const APPROVAL_WAIT_WARN = 1;
export function assessHealth(i) {
    const T = HEALTH_THRESHOLDS;
    const reasons = [];
    let level = 'ok';
    const rank = {
        ok: 0,
        warn: 1,
        bad: 2
    };
    const raise = (l, why)=>{
        reasons.push(why);
        if (rank[l] > rank[level]) level = l;
    };
    if (i.failure) {
        return {
            level: 'bad',
            reasons: [
                `tidak bisa membaca keadaan sistem: ${i.failure}`
            ]
        };
    }
    if (i.logAgeSeconds < 0) {
        return {
            level: 'bad',
            reasons: [
                'errors.log tidak ditemukan — tidak ada yang memantau'
            ]
        };
    }
    if (i.logAgeSeconds > T.LOG_STALE_SEC) {
        return {
            level: 'bad',
            reasons: [
                `log tidak bertambah ${Math.round(i.logAgeSeconds / 60)} menit — pemantauan mungkin mati`
            ]
        };
    }
    if (i.serverErrorCount >= T.SVR_BAD) {
        raise('bad', `provider gagal ${i.serverErrorCount}× dalam 30 menit — kerja sedang hilang`);
    } else if (i.serverErrorCount >= T.SVR_WARN) {
        raise('warn', `provider gagal ${i.serverErrorCount}× dalam 30 menit`);
    }
    if (i.errorCount >= T.ERR_BAD) raise('bad', `${i.errorCount} kegagalan dalam 30 menit`);
    else if (i.errorCount >= T.ERR_WARN) raise('warn', `${i.errorCount} kegagalan dalam 30 menit`);
    if (i.costUsd >= T.COST_BAD) raise('warn', `biaya sudah $${i.costUsd.toFixed(0)} — perlu keputusan`);
    else if (i.costUsd >= T.COST_WARN) raise('warn', `biaya sudah $${i.costUsd.toFixed(0)}`);
    if (i.unpricedModels >= T.UNPRICED_WARN) {
        raise('warn', `${i.unpricedModels} model belum ada tarifnya — total biaya adalah batas bawah`);
    }
    if (i.approvalsFailure) {
        raise('bad', `tidak bisa membaca keadaan persetujuan: ${i.approvalsFailure}`);
    } else if ((i.waitingApprovals ?? 0) >= APPROVAL_WAIT_WARN) {
        raise('warn', `${i.waitingApprovals} persetujuan menunggu — agent terhambat`);
    }
    return {
        level,
        reasons
    };
}
export const HEALTH_COLOR = {
    ok: 0x2f9e5e,
    warn: 0xd8a021,
    bad: 0xd03a2f
};
export const HEALTH_TW = {
    ok: 'text-emerald-400',
    warn: 'text-amber-400',
    bad: 'text-red-400'
};
