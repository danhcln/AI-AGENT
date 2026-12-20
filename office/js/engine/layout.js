// Chuyển từ Hermes Virtual Office (MIT) src/lib/office/layout.ts @ 1d23350d7df734b551bea52167d02aeaf23158e2
// bằng scripts/port-engine.mjs (bỏ kiểu TypeScript, đổi import). Xem THIRD_PARTY_NOTICES.md.
export const FLOOR = {
    width: 56,
    depth: 42
};
export const HALF_W = FLOOR.width / 2;
export const HALF_D = FLOOR.depth / 2;
export const WALL_H = 3.4;
export const WALL_T = 0.3;
export const LEVELS = 2;
export const LEVEL_H = WALL_H;
export const ROOF_Y = LEVELS * LEVEL_H;
export const CEILING_Y = LEVEL_H;
export const DOOR = {
    x: 0,
    z: HALF_D - WALL_T / 2
};
export const LEVEL_BOUNDS = {
    0: {
        x1: -HALF_W,
        x2: HALF_W,
        z1: -HALF_D,
        z2: HALF_D
    },
    1: {
        x1: -HALF_W,
        x2: HALF_W,
        z1: -HALF_D,
        z2: -9
    }
};
export const BARS = {
    north: {
        x1: -HALF_W,
        x2: HALF_W,
        z1: -HALF_D,
        z2: -9
    },
    west: {
        x1: -HALF_W,
        x2: -14,
        z1: -9,
        z2: HALF_D
    },
    east: {
        x1: 14,
        x2: HALF_W,
        z1: -9,
        z2: HALF_D
    },
    courtyard: {
        x1: -14,
        x2: 14,
        z1: -9,
        z2: 16
    },
    lobby: {
        x1: -14,
        x2: 14,
        z1: 16,
        z2: HALF_D
    }
};
const ROOM_W = HALF_W - WALL_T / 2;
const WORK_X1 = -ROOM_W;
const WORK_X2 = -14 - WALL_T / 2;
export const MEETING_ROOM_IDS = [
    'merapi',
    'rinjani',
    'bromo',
    'semeru',
    'cikurai'
];
export const ROOMS = [
    {
        id: 'lobby',
        label: 'LOBI',
        level: 0,
        ...BARS.lobby,
        door: {
            x: DOOR.x,
            z: HALF_D,
            hw: 2.2,
            hd: 0.6
        }
    },
    {
        id: 'courtyard',
        label: 'COURTYARD',
        level: 0,
        ...BARS.courtyard,
        outdoor: true
    },
    {
        id: 'terrace',
        label: 'TERAS',
        level: 0,
        ...BARS.north
    },
    {
        id: 'dev',
        label: 'DEVELOPER & INFRASTRUCTURE',
        level: 0,
        x1: WORK_X1,
        x2: WORK_X2,
        z1: -HALF_D + WALL_T / 2,
        z2: -6.9,
        door: {
            x: -14,
            z: -13.8,
            hw: 0.6,
            hd: 1.4
        }
    },
    {
        id: 'mkt',
        label: 'MARKETING & SEO',
        level: 0,
        x1: WORK_X1,
        x2: WORK_X2,
        z1: -6.9,
        z2: 6.9,
        door: {
            x: -14,
            z: 0,
            hw: 0.6,
            hd: 1.4
        }
    },
    {
        id: 'content',
        label: 'CONTENT CREATOR',
        level: 0,
        x1: WORK_X1,
        x2: WORK_X2,
        z1: 6.9,
        z2: HALF_D - WALL_T / 2,
        door: {
            x: -14,
            z: 13.8,
            hw: 0.6,
            hd: 1.4
        }
    },
    {
        id: 'leisure',
        label: 'RUANG SANTAI',
        level: 0,
        x1: 14 + WALL_T / 2,
        x2: ROOM_W,
        z1: -HALF_D + WALL_T / 2,
        z2: 2,
        door: {
            x: 14,
            z: -4,
            hw: 0.6,
            hd: 1.4
        }
    },
    {
        id: 'pantry',
        label: 'PANTRY / DAPUR',
        level: 0,
        x1: 14 + WALL_T / 2,
        x2: ROOM_W,
        z1: 2,
        z2: HALF_D - WALL_T / 2,
        door: {
            x: 14,
            z: 8,
            hw: 0.6,
            hd: 1.4
        }
    },
    {
        id: 'corridor1',
        label: 'KORIDOR EKSEKUTIF',
        level: 1,
        x1: -ROOM_W,
        x2: ROOM_W,
        z1: -11.5,
        z2: -9 + WALL_T / 2
    },
    {
        id: 'ceo',
        label: 'RUANG CEO',
        level: 1,
        x1: -ROOM_W,
        x2: -19.3,
        z1: -HALF_D + WALL_T / 2,
        z2: -11.5,
        door: {
            x: -21,
            z: -11.5,
            hw: 1.2,
            hd: 0.6
        }
    },
    {
        id: 'rinjani',
        label: 'RINJANI',
        level: 1,
        x1: -19.0,
        x2: -7.0,
        z1: -HALF_D + WALL_T / 2,
        z2: -11.5,
        door: {
            x: -13.0,
            z: -11.5,
            hw: 1.6,
            hd: 0.6
        }
    },
    {
        id: 'merapi',
        label: 'MERAPI',
        level: 1,
        x1: -6.7,
        x2: 1.7,
        z1: -HALF_D + WALL_T / 2,
        z2: -11.5,
        door: {
            x: -2.5,
            z: -11.5,
            hw: 1.2,
            hd: 0.6
        }
    },
    {
        id: 'bromo',
        label: 'BROMO',
        level: 1,
        x1: 2.0,
        x2: 10.4,
        z1: -HALF_D + WALL_T / 2,
        z2: -11.5,
        door: {
            x: 6.2,
            z: -11.5,
            hw: 1.2,
            hd: 0.6
        }
    },
    {
        id: 'semeru',
        label: 'SEMERU',
        level: 1,
        x1: 10.7,
        x2: 19.1,
        z1: -HALF_D + WALL_T / 2,
        z2: -11.5,
        door: {
            x: 14.9,
            z: -11.5,
            hw: 1.2,
            hd: 0.6
        }
    },
    {
        id: 'cikurai',
        label: 'CIKURAI',
        level: 1,
        x1: 19.4,
        x2: ROOM_W,
        z1: -HALF_D + WALL_T / 2,
        z2: -11.5,
        door: {
            x: 23.5,
            z: -11.5,
            hw: 1.2,
            hd: 0.6
        }
    }
];
export const roomById = (id)=>ROOMS.find((r)=>r.id === id);
const room = (id)=>{
    const r = roomById(id);
    if (!r) throw new Error(`unknown room: ${id}`);
    return r;
};
export const roomCentre = (id)=>{
    const r = room(id);
    return {
        x: (r.x1 + r.x2) / 2,
        z: (r.z1 + r.z2) / 2
    };
};
export const DIVISION_MEETING_ROOM = {
    tech: 'bromo',
    growth: 'semeru',
    content: 'cikurai',
    exec: 'merapi'
};
export function meetingRoomFor(participants, divisions) {
    const divs = new Set(participants.map((p)=>divisions.get(p) ?? 'tech'));
    if (divs.size === 1) {
        const only = [
            ...divs
        ][0];
        if (only !== 'exec') return DIVISION_MEETING_ROOM[only];
    }
    if (participants.length <= 4 && divs.has('exec')) return 'merapi';
    return 'rinjani';
}
function ringSeats(roomId, count, radius, offset = 0) {
    const c = roomCentre(roomId);
    return Array.from({
        length: count
    }, (_, i)=>{
        const a = offset + i / count * Math.PI * 2;
        const x = c.x + Math.cos(a) * radius;
        const z = c.z + Math.sin(a) * radius;
        return {
            x,
            z,
            facing: Math.atan2(c.x - x, c.z - z)
        };
    });
}
export const MEETING_ROOMS = {
    merapi: {
        id: 'merapi',
        label: 'MERAPI',
        roomId: 'merapi',
        seats: ringSeats('merapi', 4, 1.5, Math.PI / 4)
    },
    rinjani: {
        id: 'rinjani',
        label: 'RINJANI',
        roomId: 'rinjani',
        seats: ringSeats('rinjani', 10, 2.7)
    },
    bromo: {
        id: 'bromo',
        label: 'BROMO',
        roomId: 'bromo',
        seats: ringSeats('bromo', 3, 1.3, Math.PI / 2)
    },
    semeru: {
        id: 'semeru',
        label: 'SEMERU',
        roomId: 'semeru',
        seats: ringSeats('semeru', 3, 1.3, Math.PI / 2)
    },
    cikurai: {
        id: 'cikurai',
        label: 'CIKURAI',
        roomId: 'cikurai',
        seats: ringSeats('cikurai', 3, 1.3, Math.PI / 2)
    }
};
export const MEETING_TABLES = Object.fromEntries(MEETING_ROOM_IDS.map((id)=>{
    const c = roomCentre(MEETING_ROOMS[id].roomId);
    const r = id === 'rinjani' ? 2.0 : 0.95;
    return [
        id,
        {
            x: c.x,
            z: c.z,
            rx: r,
            rz: id === 'rinjani' ? 1.5 : 0.95
        }
    ];
}));
export const CONFERENCE = {
    x: roomCentre('rinjani').x,
    z: roomCentre('rinjani').z,
    radius: 2.0
};
export const CONFERENCE_CHAIRS = {
    count: 10,
    offset: 0,
    ring: 2.7
};
export const STAIRS = {
    x1: -10.0,
    x2: -8.6,
    z1: -10.4,
    z2: -3.2,
    axis: 'z',
    lowEnd: 'z2',
    landing: 1.4,
    fromLevel: 0,
    toLevel: 1
};
export const STAIR_FOOT = {
    x: (STAIRS.x1 + STAIRS.x2) / 2,
    z: STAIRS.z2 + 0.7
};
export const STAIR_TOP = {
    x: (STAIRS.x1 + STAIRS.x2) / 2,
    z: STAIRS.z1 + 0.3
};
export const STAIR_FLIGHT_TOP = STAIRS.z1 + STAIRS.landing;
export const STAIR_RAIL_EXTENSION = 0.35;
export function stairHeightAt(x, z) {
    if (x < STAIRS.x1 || x > STAIRS.x2) return null;
    if (z > STAIRS.z2 || z < STAIRS.z1) return null;
    if (z <= STAIR_FLIGHT_TOP) return LEVEL_H;
    const t = (z - STAIRS.z2) / (STAIR_FLIGHT_TOP - STAIRS.z2);
    return LEVEL_H * Math.min(1, Math.max(0, t));
}
export const COURTYARD = BARS.courtyard;
export const WALKWAY_W = 2.5;
export const POOL = {
    x: 0,
    z: 4,
    w: 12,
    d: 7,
    waterY: 0.05,
    deck: 1.2
};
export const WATER_Y = POOL.waterY - 0.06;
export const GYM = {
    x1: -6.5,
    x2: 6.5,
    z1: -9.0,
    z2: -2.4,
    rack: {
        x: -4.2,
        z: -5.6,
        barY: 1.32,
        benchTop: 0.52
    },
    dumbbells: {
        x: 4.2,
        z: -5.6
    },
    rig: {
        x: 0,
        z: -7.6,
        span: 3.0,
        barY: 2.39
    }
};
export const PLANTING = {
    x1: -6.0,
    x2: 6.2,
    z1: -2.4,
    z2: -0.8,
    count: 9
};
export const SUNBEDS = [
    {
        x: -9.6,
        z: 1.4,
        facing: Math.PI / 2
    },
    {
        x: -9.6,
        z: 4.0,
        facing: Math.PI / 2
    },
    {
        x: -9.6,
        z: 6.6,
        facing: Math.PI / 2
    }
];
export const POOL_BENCHES = [
    {
        x: -3.6,
        z: 9.3,
        facing: 0
    },
    {
        x: 0.0,
        z: 9.3,
        facing: 0
    },
    {
        x: 3.6,
        z: 9.3,
        facing: 0
    }
];
export const BBQ = {
    x: 8.4,
    z: -6.4
};
export const GARDEN_BEDS = [
    {
        x: 8.4,
        z: 12.6,
        w: 3.0,
        d: 1.6
    },
    {
        x: -8.4,
        z: 12.6,
        w: 3.0,
        d: 1.6
    }
];
export const POOL_LOUNGERS = SUNBEDS;
function mkDesk(index, division, seat, column, x, z, facing, side = 'near') {
    return {
        index,
        x,
        z,
        facing,
        column,
        side,
        division,
        seat,
        level: 0
    };
}
function devDesks() {
    const r = room('dev');
    const cx = (r.x1 + r.x2) / 2;
    const cz = (r.z1 + r.z2) / 2;
    return [
        mkDesk(0, 'tech', 'manager', 0, cx - 3.4, cz, Math.PI / 2),
        mkDesk(1, 'tech', 'staff', 1, cx + 2.0, cz - 2.6, -Math.PI / 2),
        mkDesk(2, 'tech', 'staff', 2, cx + 2.0, cz + 2.6, -Math.PI / 2)
    ];
}
function mktDesks() {
    const r = room('mkt');
    const cx = (r.x1 + r.x2) / 2;
    const cz = (r.z1 + r.z2) / 2;
    return [
        mkDesk(3, 'growth', 'manager', 0, cx, cz - 3.4, Math.PI / 2),
        mkDesk(4, 'growth', 'staff', 1, cx, cz, Math.PI / 2),
        mkDesk(5, 'growth', 'staff', 2, cx, cz + 3.4, Math.PI / 2)
    ];
}
function contentDesks() {
    const r = room('content');
    const cx = (r.x1 + r.x2) / 2;
    const arcZ = r.z1 + 7.6;
    return [
        mkDesk(6, 'content', 'manager', 0, cx - 4.0, arcZ + 1.4, Math.PI),
        mkDesk(7, 'content', 'staff', 1, cx, arcZ + 2.2, Math.PI),
        mkDesk(8, 'content', 'staff', 2, cx + 4.0, arcZ + 1.4, Math.PI)
    ];
}
export const ROOM_PROPS = (()=>{
    const out = [];
    const dev = room('dev');
    const mkt = room('mkt');
    const content = room('content');
    const devInnerW = dev.x1 + 0.15;
    out.push({
        id: 'dev-rack',
        room: 'dev',
        kind: 'rack',
        x: devInnerW + 0.45,
        z: dev.z1 + 2.2,
        hw: 0.45,
        hd: 0.6,
        h: 2.1
    });
    out.push({
        id: 'dev-whiteboard',
        room: 'dev',
        kind: 'whiteboard',
        x: devInnerW + 0.12,
        z: (dev.z1 + dev.z2) / 2,
        hw: 0.12,
        hd: 1.6,
        h: 2.2
    });
    out.push({
        id: 'dev-bench',
        room: 'dev',
        kind: 'bench',
        x: devInnerW + 0.5,
        z: dev.z2 - 2.4,
        hw: 0.5,
        hd: 1.1,
        h: 0.92
    });
    out.push({
        id: 'dev-shelf',
        room: 'dev',
        kind: 'shelf',
        x: (dev.x1 + dev.x2) / 2 + 3.6,
        z: dev.z1 + 0.4,
        hw: 1.2,
        hd: 0.22,
        h: 1.9
    });
    out.push({
        id: 'dev-plant',
        room: 'dev',
        kind: 'plant',
        x: dev.x2 - 1.2,
        z: dev.z2 - 1.2,
        hw: 0.32,
        hd: 0.32,
        h: 1.1
    });
    out.push({
        id: 'mkt-screenwall',
        room: 'mkt',
        kind: 'screenwall',
        x: (mkt.x1 + mkt.x2) / 2,
        z: mkt.z1 + 0.45,
        hw: 2.4,
        hd: 0.22,
        h: 2.0
    });
    out.push({
        id: 'mkt-shelf',
        room: 'mkt',
        kind: 'shelf',
        x: mkt.x1 + 0.55,
        z: mkt.z2 - 3.0,
        hw: 0.3,
        hd: 1.6,
        h: 1.7
    });
    out.push({
        id: 'mkt-nook',
        room: 'mkt',
        kind: 'nook',
        x: mkt.x1 + 2.2,
        z: mkt.z2 - 2.0,
        hw: 0.55,
        hd: 0.55,
        h: 0.42
    });
    out.push({
        id: 'mkt-plant',
        room: 'mkt',
        kind: 'plant',
        x: mkt.x2 - 1.2,
        z: mkt.z1 + 1.2,
        hw: 0.32,
        hd: 0.32,
        h: 1.1
    });
    const innerS = content.z2 - 0.15;
    const innerN = content.z1 + 0.15;
    const innerW = content.x1 + 0.15;
    const innerE = content.x2 - 0.15;
    const cx = (content.x1 + content.x2) / 2;
    out.push({
        id: 'content-backdrop',
        room: 'content',
        kind: 'backdrop',
        x: cx,
        z: innerS - 0.12,
        hw: 2.4,
        hd: 0.12,
        h: 2.4
    });
    out.push({
        id: 'content-tripod',
        room: 'content',
        kind: 'tripod',
        x: cx,
        z: innerS - 2.4,
        hw: 0.25,
        hd: 0.25,
        h: 1.55,
        facing: 0
    });
    out.push({
        id: 'content-light',
        room: 'content',
        kind: 'lightstand',
        x: cx - 2.6,
        z: innerS - 2.0,
        hw: 0.25,
        hd: 0.25,
        h: 1.9,
        facing: Math.atan2(cx - (cx - 2.6), innerS - 0.12 - (innerS - 2.0))
    });
    out.push({
        id: 'content-shelf-w',
        room: 'content',
        kind: 'shelf',
        x: innerW + 0.3,
        z: innerN + 1.7,
        hw: 0.3,
        hd: 1.5,
        h: 1.9
    });
    out.push({
        id: 'content-shelf-e',
        room: 'content',
        kind: 'shelf',
        x: innerE - 0.3,
        z: innerN + 1.7,
        hw: 0.3,
        hd: 1.5,
        h: 1.9
    });
    out.push({
        id: 'content-bench',
        room: 'content',
        kind: 'bench',
        x: cx,
        z: innerN + 0.7,
        hw: 1.7,
        hd: 0.5,
        h: 0.92
    });
    out.push({
        id: 'content-plant-w',
        room: 'content',
        kind: 'plant',
        x: innerW + 0.55,
        z: innerS - 0.8,
        hw: 0.3,
        hd: 0.3,
        h: 1.1
    });
    out.push({
        id: 'content-plant-e',
        room: 'content',
        kind: 'plant',
        x: innerE - 0.55,
        z: innerS - 0.8,
        hw: 0.3,
        hd: 0.3,
        h: 1.1
    });
    return out;
})();
export function desksForDivision(div) {
    return DESKS.filter((d)=>d.division === div).sort((a, b)=>a.index - b.index);
}
export function managerDesk(div) {
    return DESKS.find((d)=>d.division === div && d.seat === 'manager');
}
export function deskByIndex(index) {
    return DESKS.find((d)=>d.index === index);
}
export const HIP_LIFT = 0.011;
export const SEATS = {
    chair: {
        hip: 0.516,
        thigh: -86,
        knee: 90.75,
        thickness: 0.07
    },
    sofa: {
        hip: 0.46,
        thigh: -88,
        knee: 66,
        thickness: 0.34
    },
    bench: {
        hip: 0.516,
        thigh: -86,
        knee: 90.75,
        thickness: 0.3
    },
    stool: {
        hip: 0.655,
        thigh: -95,
        knee: 110,
        thickness: 0.07,
        footY: 0.24
    }
};
export const seatTop = (s)=>SEATS[s].hip - HIP_LIFT;
export const DESK_CHAIR = {
    x: 0,
    z: 1.0
};
export const SEAT_BACK_OFFSET = -0.06;
export const DESK_SEAT = {
    x: 0,
    z: DESK_CHAIR.z + SEAT_BACK_OFFSET
};
export function deskSeatWorld(desk) {
    const s = Math.sin(desk.facing);
    const c = Math.cos(desk.facing);
    const dz = desk.seatDist ?? DESK_SEAT.z;
    return {
        x: desk.x + DESK_SEAT.x * c + dz * s,
        z: desk.z - DESK_SEAT.x * s + dz * c,
        facing: desk.facing + Math.PI
    };
}
export function deskVisitorWorld(desk) {
    const v = visitorSpot(desk);
    return {
        x: v.x,
        z: v.z,
        facing: Math.atan2(desk.x - v.x, desk.z - v.z)
    };
}
export function visitorSpot(desk) {
    const off = desk.side === 'near' ? 1.35 : -1.35;
    return {
        x: desk.x + 1.15,
        z: desk.z + off
    };
}
export const BOARD_D = 0.14;
export const BOARD_REVEAL = 0.35;
export const KANBAN_BOARD = {
    x: roomCentre('rinjani').x,
    y: LEVEL_H + 1.55,
    z: room('rinjani').z1 + WALL_T + BOARD_D / 2 + 0.02,
    w: 6.0,
    h: 2.4
};
export const BOARD_COLUMNS = [
    'TODO',
    'JALAN',
    'REVIEW',
    'SELESAI'
];
export const RECEPTION = {
    x: -7.0,
    z: 18.6
};
export const PANTRY = {
    x: 25.6,
    z: 8
};
export const PANTRY_STOOLS = [
    6.4,
    8.0,
    9.6
];
export const PANTRY_STOOL_GAP = -1.05;
export const FRIDGE = {
    x: PANTRY.x,
    z: 5.0,
    w: 0.85,
    d: 0.8,
    h: 1.9
};
export const PANTRY_COUNTER = {
    z1: 6.0,
    z2: 11.2,
    d: 0.9,
    h: 0.9
};
export const PANTRY_COFFEE_Z = 10.2;
export const PANTRY_SINK_Z = 7.0;
export const WATER_COOLER = {
    x: PANTRY.x - 0.1,
    z: 11.8,
    w: 0.42,
    d: 0.42,
    h: 1.6
};
export const LOUNGE = {
    x: 22.5,
    z: -18.2
};
export const LOUNGE_TV = {
    x: 22.5,
    z: -20.78,
    y: 1.5
};
export const LOUNGE_TABLE = {
    x: 22.5,
    z: -19.6
};
export const DARTBOARD = {
    x: 27.7,
    z: -13.0,
    y: 1.73,
    r: 0.225
};
export const DART_THROW = {
    x: 25.3,
    z: -13.0
};
export const RACING_RIGS = [
    {
        x: 18.0,
        z: -14.0,
        facing: 0
    },
    {
        x: 20.0,
        z: -14.0,
        facing: 0
    },
    {
        x: 22.0,
        z: -14.0,
        facing: 0
    },
    {
        x: 24.0,
        z: -14.0,
        facing: 0
    }
];
export const RACING_SEAT_H = 0.46;
export const BOWLING = {
    z: 1.08,
    w: 1.06,
    gutter: 0.24,
    xFoul: 15.9,
    xEnd: 27.1,
    y: 0.05,
    headPinX: 26.1,
    pinSpacing: 0.305
};
export const PIN_R = 0.06;
export const PIN_H = 0.38;
export const BALL_R = 0.109;
export const BOWLING_STAND_X = BOWLING.xFoul - 0.75;
export const PIN_OFFSETS = [
    [
        0,
        0
    ],
    [
        -0.5,
        0.866
    ],
    [
        0.5,
        0.866
    ],
    [
        -1,
        1.732
    ],
    [
        0,
        1.732
    ],
    [
        1,
        1.732
    ],
    [
        -1.5,
        2.598
    ],
    [
        -0.5,
        2.598
    ],
    [
        0.5,
        2.598
    ],
    [
        1.5,
        2.598
    ]
];
export const DINING_SETS = [
    {
        x: 17.0,
        z: 6.0,
        facing: Math.PI / 2,
        w: 1.8,
        d: 0.9
    },
    {
        x: 17.0,
        z: 10.6,
        facing: Math.PI / 2,
        w: 1.8,
        d: 0.9
    },
    {
        x: 17.0,
        z: 15.2,
        facing: Math.PI / 2,
        w: 1.8,
        d: 0.9
    },
    {
        x: 21.6,
        z: 6.0,
        facing: Math.PI / 2,
        w: 1.8,
        d: 0.9
    },
    {
        x: 21.6,
        z: 10.6,
        facing: Math.PI / 2,
        w: 1.8,
        d: 0.9
    },
    {
        x: 21.6,
        z: 15.2,
        facing: Math.PI / 2,
        w: 1.8,
        d: 0.9
    }
];
export const TERRACE_SEAT_H = 0.5;
export const TERRACE_BOUNDS = {
    x1: -14.0,
    x2: 14.0,
    z1: -20.4,
    z2: -9.6
};
export const TERRACE_PROPS = (()=>{
    const out = [];
    const zN = -19.3;
    const zS = -10.7;
    out.push({
        id: 'terr-workbar',
        kind: 'workbar',
        x: -4.0,
        z: zN,
        hw: 5.6,
        hd: 0.42,
        h: 0.95
    });
    for(let i = 0; i < 5; i++){
        const bx = -4.0 - 5.6 + 1.0 + i * 2.3;
        out.push({
            id: `terr-stool-${i}`,
            kind: 'stool',
            x: bx,
            z: zN + 0.95,
            hw: 0.22,
            hd: 0.22,
            h: TERRACE_SEAT_H + 0.14,
            facing: Math.PI
        });
    }
    out.push({
        id: 'terr-coffee',
        kind: 'coffee',
        x: 3.6,
        z: zN + 0.4,
        hw: 0.3,
        hd: 0.3,
        h: 1.6
    });
    out.push({
        id: 'terr-shelf',
        kind: 'shelf',
        x: -13.2,
        z: zN + 0.6,
        hw: 0.3,
        hd: 1.2,
        h: 1.7
    });
    out.push({
        id: 'terr-sofa-a',
        kind: 'sofa',
        x: -11.0,
        z: zS,
        hw: 1.3,
        hd: 0.5,
        h: 0.8,
        facing: Math.PI
    });
    out.push({
        id: 'terr-sofa-b',
        kind: 'sofa',
        x: -4.0,
        z: zS,
        hw: 1.3,
        hd: 0.5,
        h: 0.8,
        facing: Math.PI
    });
    out.push({
        id: 'terr-lowtable',
        kind: 'lowtable',
        x: -7.5,
        z: zS - 0.2,
        hw: 0.9,
        hd: 0.45,
        h: 0.4
    });
    out.push({
        id: 'terr-locker',
        kind: 'locker',
        x: 12.0,
        z: -15.0,
        hw: 0.42,
        hd: 2.2,
        h: 1.8
    });
    out.push({
        id: 'terr-plant-e',
        kind: 'plant',
        x: 12.6,
        z: zN + 1.0,
        hw: 0.3,
        hd: 0.3,
        h: 1.1
    });
    out.push({
        id: 'terr-plant-w',
        kind: 'plant',
        x: -13.4,
        z: zS - 0.4,
        hw: 0.3,
        hd: 0.3,
        h: 1.1
    });
    return out;
})();
export const DINING_CHAIR_OFFSET = 0.78;
export function diningChairs(set) {
    const ax = Math.sin(set.facing);
    const az = Math.cos(set.facing);
    const bx = Math.cos(set.facing);
    const bz = -Math.sin(set.facing);
    const halfW = set.w / 2 + 0.42;
    const halfD = set.d / 2 + 0.42;
    return [
        {
            x: set.x + ax * halfW,
            z: set.z + az * halfW
        },
        {
            x: set.x - ax * halfW,
            z: set.z - az * halfW
        },
        {
            x: set.x + bx * halfD,
            z: set.z + bz * halfD
        },
        {
            x: set.x - bx * halfD,
            z: set.z - bz * halfD
        }
    ];
}
export function diningChairFacing(set, cx, cz) {
    return Math.atan2(-(set.x - cx), -(set.z - cz));
}
export function faceToward(x, z, tx, tz) {
    return Math.atan2(tx - x, tz - z);
}
export function wrapAngle(a) {
    const TAU = Math.PI * 2;
    let r = a - Math.floor((a + Math.PI) / TAU) * TAU;
    if (r <= -Math.PI) r += TAU;
    return r;
}
export const CEO_ROOM_ROLES = [
    'ceo',
    'manager'
];
export function mayEnterCeoRoom(role) {
    return CEO_ROOM_ROLES.includes(role);
}
export function insideCeoRoom(x, z, pad = 0) {
    const r = ROOMS.find((room)=>room.id === 'ceo');
    if (!r) return false;
    return x > r.x1 - pad && x < r.x2 + pad && z > r.z1 - pad && z < r.z2 + pad;
}
export const CEO_SUITE = {
    desk: {
        x: -23.6,
        z: -17.7,
        w: 2.4,
        d: 1.1,
        h: 0.74
    },
    bossChair: {
        x: -23.6,
        z: -19.1,
        facing: 0,
        w: 0.72,
        d: 0.72
    },
    guestChairs: [
        {
            x: -24.45,
            z: -16.35,
            facing: Math.PI
        },
        {
            x: -22.75,
            z: -16.35,
            facing: Math.PI
        }
    ],
    guestChair: {
        w: 0.62,
        d: 0.6
    },
    plants: [
        {
            x: -27.3,
            z: -20.45
        },
        {
            x: -19.8,
            z: -20.45
        },
        {
            x: -27.3,
            z: -12.3
        },
        {
            x: -19.75,
            z: -13.4
        }
    ],
    plantR: 0.34,
    coffeeTable: {
        x: -25.9,
        z: -14.5,
        w: 1.2,
        d: 0.7,
        h: 0.4
    },
    sofa3: {
        x: -27.35,
        z: -14.5,
        facing: Math.PI / 2,
        len: 3.1,
        depth: 0.9
    },
    sofa1: {
        x: -25.6,
        z: -12.1,
        facing: Math.PI,
        len: 1.1,
        depth: 0.9
    },
    tv: {
        x: -19.36,
        z: -15.8,
        t: 0.12,
        len: 1.8,
        y0: 1.0,
        y1: 2.1
    },
    whiteboard: {
        x: -24.6,
        z: -20.76,
        len: 3.4,
        t: 0.16,
        y0: 0.6,
        y1: 2.1
    }
};
function execDesks() {
    const d = CEO_SUITE.desk;
    return [
        {
            ...mkDesk(9, 'exec', 'manager', 0, d.x, d.z, Math.PI, 'far'),
            level: 1,
            seatDist: d.z - CEO_SUITE.bossChair.z
        }
    ];
}
export const DESKS = [
    ...devDesks(),
    ...mktDesks(),
    ...contentDesks(),
    ...execDesks()
];
const OVERFLOW_ORDER = [
    'tech',
    'growth',
    'content',
    'exec'
];
export function assignDesks(members) {
    const out = new Map();
    const free = new Set(DESKS.map((d)=>d.index));
    const allowed = (m, d)=>d.level === 0 || mayEnterCeoRoom(m.role);
    const order = (a, b)=>(a.busy ? 0 : 1) - (b.busy ? 0 : 1) || a.name.localeCompare(b.name);
    const overflow = [];
    for (const div of [
        'exec',
        'tech',
        'growth',
        'content'
    ]){
        const pool = desksForDivision(div);
        for (const m of members.filter((x)=>x.division === div).sort(order)){
            const desk = pool.find((d)=>free.has(d.index) && allowed(m, d));
            if (desk) {
                free.delete(desk.index);
                out.set(m.name, desk.index);
            } else {
                overflow.push(m);
            }
        }
    }
    const spare = OVERFLOW_ORDER.flatMap((div)=>desksForDivision(div));
    for (const m of overflow.sort(order)){
        const desk = spare.find((d)=>free.has(d.index) && allowed(m, d));
        if (desk) free.delete(desk.index);
        out.set(m.name, desk ? desk.index : null);
    }
    return out;
}
const fp = (id, x, z, hw, hd, h, kind = 'prop', level = 0)=>({
        id,
        x,
        z,
        hw,
        hd,
        h,
        kind,
        level
    });
function wallSeg(id, x1, z1, x2, z2, level = 0) {
    const x = (x1 + x2) / 2;
    const z = (z1 + z2) / 2;
    const hw = Math.abs(x2 - x1) / 2 || WALL_T / 2;
    const hd = Math.abs(z2 - z1) / 2 || WALL_T / 2;
    return fp(id, x, z, hw, hd, WALL_H, 'wall', level);
}
const W = (v)=>v > 0 ? v - WALL_T / 2 : v + WALL_T / 2;
const OUT = WALL_T / 2;
export function courtyardWallSegments() {
    const out = [];
    const ENCLOSED = [
        'dev',
        'mkt',
        'content',
        'leisure',
        'pantry'
    ];
    for (const r of ROOMS.filter((x)=>x.level === 0 && x.door && ENCLOSED.includes(x.id))){
        const d = r.door;
        const xw = d.x < 0 ? -14 : 14;
        if (d.z - d.hd > r.z1 + 0.1) out.push({
            id: `${r.id}-wall-a`,
            x1: xw,
            z1: r.z1,
            x2: xw,
            z2: d.z - d.hd
        });
        if (d.z + d.hd < r.z2 - 0.1) out.push({
            id: `${r.id}-wall-b`,
            x1: xw,
            z1: d.z + d.hd,
            x2: xw,
            z2: r.z2
        });
    }
    return out;
}
export const FOOTPRINTS = [
    wallSeg('out-n', -HALF_W, -HALF_D, HALF_W, -HALF_D),
    wallSeg('out-w', -HALF_W, -HALF_D, -HALF_W, HALF_D),
    wallSeg('out-e', HALF_W, -HALF_D, HALF_W, HALF_D),
    wallSeg('out-sw', -HALF_W, HALF_D, -14, HALF_D),
    wallSeg('out-se', 14, HALF_D, HALF_W, HALF_D),
    wallSeg('lobby-s-w', -14, HALF_D, -2.2, HALF_D),
    wallSeg('lobby-s-e', 2.2, HALF_D, 14, HALF_D),
    ...courtyardWallSegments().map((s)=>wallSeg(s.id, s.x1, s.z1, s.x2, s.z2)),
    ...[
        [
            -12.5,
            -9
        ],
        [
            -7.5,
            -9
        ],
        [
            -2.5,
            -9
        ],
        [
            2.5,
            -9
        ],
        [
            7.5,
            -9
        ],
        [
            12.5,
            -9
        ]
    ].map(([x, z], i)=>fp(`terrace-col-${i}`, x, z, 0.28, 0.28, WALL_H, 'wall')),
    wallSeg('lobby-n-w', -14, 16, -4, 16),
    wallSeg('lobby-n-e', 4, 16, 14, 16),
    wallSeg('part-dev-mkt', WORK_X1, -6.9, WORK_X2, -6.9),
    wallSeg('part-mkt-content', WORK_X1, 6.9, WORK_X2, 6.9),
    wallSeg('part-leisure-pantry', 14 + WALL_T / 2, 2, ROOM_W, 2),
    ...(()=>{
        const out = [];
        const zWall = -11.5;
        const rooms = ROOMS.filter((r)=>r.level === 1 && r.id !== 'corridor1');
        const sorted = [
            ...rooms
        ].sort((a, b)=>a.x1 - b.x1);
        for (const r of sorted){
            const d = r.door;
            if (d.x - d.hw > r.x1 + 0.05) {
                out.push(wallSeg(`l1-${r.id}-s-w`, r.x1, zWall, d.x - d.hw, zWall, 1));
            }
            if (d.x + d.hw < r.x2 - 0.05) {
                out.push(wallSeg(`l1-${r.id}-s-e`, d.x + d.hw, zWall, r.x2, zWall, 1));
            }
            const next = sorted.find((o)=>Math.abs(o.x1 - r.x2) < 0.6);
            if (next) {
                out.push(wallSeg(`l1-${r.id}-e`, r.x2, r.z1, next.x1, r.z2 + WALL_T / 2, 1));
            }
        }
        return out;
    })(),
    ...DESKS.filter((d)=>d.level === 0).flatMap((d)=>{
        const s = Math.sin(d.facing);
        const c = Math.cos(d.facing);
        const chair = {
            x: d.x + DESK_CHAIR.z * s,
            z: d.z + DESK_CHAIR.z * c
        };
        const facesAlongX = Math.abs(s) > 0.5;
        const hw = facesAlongX ? 0.85 : 0.5;
        const hd = facesAlongX ? 0.5 : 0.85;
        return [
            fp(`desk-${d.index}`, d.x, d.z, hw, hd, 0.72, 'desk'),
            fp(`chair-${d.index}`, chair.x, chair.z, 0.32, 0.32, 0.5, 'seat')
        ];
    }),
    ...ROOM_PROPS.map((p)=>fp(p.id, p.x, p.z, p.hw, p.hd, p.h, p.kind === 'nook' ? 'desk' : undefined)),
    ...TERRACE_PROPS.map((p)=>fp(p.id, p.x, p.z, p.hw, p.hd, p.h, p.kind === 'sofa' || p.kind === 'tbench' || p.kind === 'stool' ? 'seat' : p.kind === 'lowtable' || p.kind === 'longtable' || p.kind === 'workbar' ? 'desk' : undefined)),
    ...MEETING_ROOM_IDS.map((id)=>{
        const t = MEETING_TABLES[id];
        return fp(`mtable-${id}`, t.x, t.z, t.rx, t.rz, 0.72, 'desk', 1);
    }),
    ...MEETING_ROOM_IDS.flatMap((id)=>MEETING_ROOMS[id].seats.map((s, i)=>fp(`mchair-${id}-${i}`, s.x, s.z, 0.3, 0.3, 0.5, 'seat', 1))),
    fp('pool-basin', POOL.x, POOL.z, POOL.w / 2, POOL.d / 2, 0.62, 'prop'),
    fp('bbq', BBQ.x, BBQ.z, 0.95, 0.62, 0.95),
    ...GARDEN_BEDS.map((g, i)=>fp(`garden-bed-${i}`, g.x, g.z, g.w / 2, g.d / 2, 0.5)),
    fp('planting-band', (PLANTING.x1 + PLANTING.x2) / 2, (PLANTING.z1 + PLANTING.z2) / 2, (PLANTING.x2 - PLANTING.x1) / 2, (PLANTING.z2 - PLANTING.z1) / 2, 0.62),
    fp('gym-rack', GYM.rack.x, GYM.rack.z, 0.7, 0.9, 1.25),
    fp('gym-dumbbells', GYM.dumbbells.x, GYM.dumbbells.z, 1.1, 0.45, 0.95),
    fp('gym-rig-w', GYM.rig.x - GYM.rig.span / 2, GYM.rig.z, 0.12, 0.12, 2.45),
    fp('gym-rig-e', GYM.rig.x + GYM.rig.span / 2, GYM.rig.z, 0.12, 0.12, 2.45),
    ...POOL_BENCHES.map((b, i)=>fp(`bench-${i}`, b.x, b.z, 0.55, 0.22, 0.5, 'seat')),
    ...POOL_LOUNGERS.map((l, i)=>fp(`lounger-${i}`, l.x, l.z, 0.45, 0.85, 0.5, 'seat')),
    fp('reception', RECEPTION.x, RECEPTION.z, 1.8, 0.45, 1.05, 'desk'),
    fp('reception-chair', RECEPTION.x, RECEPTION.z - 1.15, 0.32, 0.32, 0.5, 'seat'),
    fp('pantry-counter', PANTRY.x, (PANTRY_COUNTER.z1 + PANTRY_COUNTER.z2) / 2, PANTRY_COUNTER.d / 2, (PANTRY_COUNTER.z2 - PANTRY_COUNTER.z1) / 2, PANTRY_COUNTER.h),
    fp('pantry-fridge', FRIDGE.x, FRIDGE.z, FRIDGE.w / 2, FRIDGE.d / 2, FRIDGE.h),
    ...PANTRY_STOOLS.map((z, i)=>fp(`stool-${i}`, PANTRY.x + PANTRY_STOOL_GAP, z, 0.24, 0.24, 0.62, 'seat')),
    fp('pantry-water-cooler', WATER_COOLER.x, WATER_COOLER.z, WATER_COOLER.w / 2, WATER_COOLER.d / 2, WATER_COOLER.h),
    ...DINING_SETS.flatMap((s, si)=>[
            fp(`dining-${si}-table`, s.x, s.z, s.d / 2 + 0.1, s.w / 2 + 0.1, 0.75, 'desk'),
            ...diningChairs(s).map((c, ci)=>fp(`dining-${si}-chair-${ci}`, c.x, c.z, 0.32, 0.32, 0.5, 'seat'))
        ]),
    fp('lounge-sofa', LOUNGE.x, LOUNGE.z, 1.5, 0.55, 0.85, 'seat'),
    fp('lounge-table', LOUNGE_TABLE.x, LOUNGE_TABLE.z, 0.6, 0.3, 0.44, 'desk'),
    ...RACING_RIGS.map((r, i)=>fp(`lounge-racing-${i}`, r.x, r.z - 0.5, 0.7, 1.3, 0.9)),
    fp('lounge-dartboard', DARTBOARD.x, DARTBOARD.z, 0.08, DARTBOARD.r * 1.2, DARTBOARD.y + DARTBOARD.r),
    fp('lounge-bowling', (BOWLING.xFoul + BOWLING.xEnd) / 2, BOWLING.z, (BOWLING.xEnd - BOWLING.xFoul) / 2, BOWLING.w / 2 + BOWLING.gutter, BOWLING.y + PIN_H),
    fp('lounge-bowling-return', BOWLING.xFoul - 0.1, BOWLING.z - (BOWLING.w / 2 + BOWLING.gutter + 0.36), 0.95, 0.17, BOWLING.y + 0.95),
    fp('ceo-desk', CEO_SUITE.desk.x, CEO_SUITE.desk.z, CEO_SUITE.desk.w / 2, CEO_SUITE.desk.d / 2, 0.75, 'desk', 1),
    fp('ceo-chair', CEO_SUITE.bossChair.x, CEO_SUITE.bossChair.z, CEO_SUITE.bossChair.w / 2, CEO_SUITE.bossChair.d / 2, 0.5, 'seat', 1),
    ...CEO_SUITE.guestChairs.map((g, i)=>fp(`ceo-guest-${i}`, g.x, g.z, CEO_SUITE.guestChair.w / 2, CEO_SUITE.guestChair.d / 2, 0.5, 'seat', 1)),
    fp('ceo-coffee-table', CEO_SUITE.coffeeTable.x, CEO_SUITE.coffeeTable.z, CEO_SUITE.coffeeTable.w / 2, CEO_SUITE.coffeeTable.d / 2, CEO_SUITE.coffeeTable.h, 'desk', 1),
    fp('ceo-sofa', CEO_SUITE.sofa3.x, CEO_SUITE.sofa3.z, CEO_SUITE.sofa3.depth / 2, CEO_SUITE.sofa3.len / 2, 0.85, 'seat', 1),
    fp('ceo-sofa-1', CEO_SUITE.sofa1.x, CEO_SUITE.sofa1.z, CEO_SUITE.sofa1.len / 2, CEO_SUITE.sofa1.depth / 2, 0.85, 'seat', 1),
    fp('ceo-tv', CEO_SUITE.tv.x, CEO_SUITE.tv.z, CEO_SUITE.tv.t / 2, CEO_SUITE.tv.len / 2, CEO_SUITE.tv.y1, 'prop', 1),
    fp('ceo-whiteboard', CEO_SUITE.whiteboard.x, CEO_SUITE.whiteboard.z, CEO_SUITE.whiteboard.len / 2, CEO_SUITE.whiteboard.t / 2, CEO_SUITE.whiteboard.y1, 'prop', 1),
    ...CEO_SUITE.plants.map((p, i)=>fp(`ceo-plant-${i}`, p.x, p.z, 0.3, 0.3, 1.4, 'prop', 1))
];
export const IDLE_SPOTS = [
    ...POOL_BENCHES.map((b)=>({
            x: b.x,
            z: b.z,
            act: 'pool',
            seated: true,
            face: faceToward(b.x, b.z, POOL.x, POOL.z),
            level: 0
        })),
    ...SUNBEDS.map((b)=>({
            x: b.x,
            z: b.z,
            act: 'recline',
            seated: true,
            face: b.facing,
            level: 0
        })),
    {
        x: -4.0,
        z: 4.0,
        act: 'swim',
        water: true,
        face: -Math.PI / 2,
        level: 0
    },
    {
        x: -1.5,
        z: 4.0,
        act: 'swim',
        water: true,
        face: -Math.PI / 2,
        level: 0
    },
    {
        x: 1.5,
        z: 4.0,
        act: 'swim',
        water: true,
        face: Math.PI / 2,
        level: 0
    },
    {
        x: 4.0,
        z: 4.0,
        act: 'swim',
        water: true,
        face: Math.PI / 2,
        level: 0
    },
    {
        x: GYM.rack.x + 1.15,
        z: GYM.rack.z + 0.75,
        act: 'barbell',
        face: faceToward(GYM.rack.x + 1.15, GYM.rack.z + 0.75, GYM.rack.x, GYM.rack.z),
        level: 0
    },
    {
        x: GYM.rack.x,
        z: GYM.rack.z,
        act: 'benchpress',
        bench: true,
        face: Math.PI,
        level: 0
    },
    {
        x: GYM.dumbbells.x - 0.6,
        z: GYM.dumbbells.z + 0.9,
        act: 'dumbbell',
        face: faceToward(GYM.dumbbells.x - 0.6, GYM.dumbbells.z + 0.9, GYM.dumbbells.x, GYM.dumbbells.z),
        level: 0
    },
    {
        x: GYM.dumbbells.x + 0.2,
        z: GYM.dumbbells.z + 1.5,
        act: 'dumbbell',
        face: faceToward(GYM.dumbbells.x + 0.2, GYM.dumbbells.z + 1.5, GYM.dumbbells.x, GYM.dumbbells.z),
        level: 0
    },
    {
        x: GYM.rig.x,
        z: GYM.rig.z,
        act: 'pullup',
        face: Math.PI,
        level: 0
    },
    {
        x: GYM.rig.x + 0.85,
        z: GYM.rig.z,
        act: 'muscleup',
        face: Math.PI,
        level: 0
    },
    {
        x: BBQ.x - 1.55,
        z: BBQ.z,
        act: 'bbq',
        face: faceToward(BBQ.x - 1.55, BBQ.z, BBQ.x, BBQ.z),
        level: 0
    },
    {
        x: BBQ.x - 0.35,
        z: BBQ.z + 1.45,
        act: 'bbq',
        face: faceToward(BBQ.x - 0.35, BBQ.z + 1.45, BBQ.x, BBQ.z),
        level: 0
    },
    {
        x: BBQ.x + 1.45,
        z: BBQ.z - 0.9,
        act: 'bbq',
        face: faceToward(BBQ.x + 1.45, BBQ.z - 0.9, BBQ.x, BBQ.z),
        level: 0
    },
    {
        x: PLANTING.x1 + 1.6,
        z: PLANTING.z2 + 0.75,
        act: 'garden',
        face: faceToward(PLANTING.x1 + 1.6, PLANTING.z2 + 0.75, PLANTING.x1 + 1.6, (PLANTING.z1 + PLANTING.z2) / 2),
        level: 0
    },
    {
        x: (PLANTING.x1 + PLANTING.x2) / 2,
        z: PLANTING.z2 + 0.75,
        act: 'garden',
        face: faceToward((PLANTING.x1 + PLANTING.x2) / 2, PLANTING.z2 + 0.75, (PLANTING.x1 + PLANTING.x2) / 2, (PLANTING.z1 + PLANTING.z2) / 2),
        level: 0
    },
    {
        x: PLANTING.x2 - 1.6,
        z: PLANTING.z2 + 0.75,
        act: 'garden',
        face: faceToward(PLANTING.x2 - 1.6, PLANTING.z2 + 0.75, PLANTING.x2 - 1.6, (PLANTING.z1 + PLANTING.z2) / 2),
        level: 0
    },
    ...PANTRY_STOOLS.map((z)=>({
            x: PANTRY.x + PANTRY_STOOL_GAP,
            z,
            act: 'coffee',
            seated: true,
            face: faceToward(PANTRY.x + PANTRY_STOOL_GAP, z, PANTRY.x, z),
            level: 0
        })),
    ...DINING_SETS.flatMap((s)=>diningChairs(s).map((c)=>({
                x: c.x,
                z: c.z,
                act: 'eat',
                seated: true,
                face: faceToward(c.x, c.z, s.x, s.z),
                level: 0
            }))),
    {
        x: LOUNGE.x,
        z: LOUNGE.z,
        act: 'sofa',
        seated: true,
        face: faceToward(LOUNGE.x, LOUNGE.z, LOUNGE_TV.x, LOUNGE_TV.z),
        level: 0
    },
    ...ROOM_PROPS.filter((p)=>p.kind === 'nook').flatMap((n)=>[
            {
                x: n.x - 0.95,
                z: n.z,
                act: 'sofa',
                seated: true,
                face: faceToward(n.x - 0.95, n.z, n.x, n.z),
                level: 0
            },
            {
                x: n.x + 0.95,
                z: n.z,
                act: 'sofa',
                seated: true,
                face: faceToward(n.x + 0.95, n.z, n.x, n.z),
                level: 0
            }
        ]),
    {
        x: DART_THROW.x,
        z: DART_THROW.z,
        act: 'dart',
        face: faceToward(DART_THROW.x, DART_THROW.z, DARTBOARD.x, DARTBOARD.z),
        level: 0
    },
    ...RACING_RIGS.map((r)=>({
            x: r.x,
            z: r.z,
            act: 'racing',
            seated: true,
            face: r.facing + Math.PI,
            level: 0
        })),
    {
        x: BOWLING_STAND_X,
        z: BOWLING.z,
        act: 'bowling',
        face: faceToward(BOWLING_STAND_X, BOWLING.z, BOWLING.headPinX, BOWLING.z),
        level: 0
    },
    ...TERRACE_PROPS.filter((p)=>p.kind === 'stool').map((p)=>({
            x: p.x,
            z: p.z,
            act: 'coffee',
            seated: true,
            face: Math.PI,
            level: 0
        })),
    ...TERRACE_PROPS.filter((p)=>p.kind === 'sofa').map((p)=>({
            x: p.x,
            z: p.z,
            act: 'sofa',
            seated: true,
            face: faceToward(p.x, p.z, POOL.x, POOL.z),
            level: 0
        })),
    ...TERRACE_PROPS.filter((p)=>p.kind === 'tbench').map((p)=>({
            x: p.x,
            z: p.z,
            act: 'eat',
            seated: true,
            face: faceToward(p.x, p.z, p.x + 1.6, p.z),
            level: 0
        })),
    {
        x: 0,
        z: 12.5,
        act: 'idle',
        face: Math.PI,
        level: 0
    },
    {
        x: 10,
        z: 12.6,
        act: 'idle',
        face: -Math.PI / 2,
        level: 0
    },
    {
        x: -10,
        z: 12.6,
        act: 'idle',
        face: Math.PI / 2,
        level: 0
    },
    {
        x: 0,
        z: -8.2,
        act: 'idle',
        face: Math.PI,
        level: 0
    },
    {
        x: -4,
        z: 18.5,
        act: 'idle',
        face: 0,
        level: 0
    },
    {
        x: 4,
        z: 18.5,
        act: 'idle',
        face: 0,
        level: 0
    },
    {
        x: roomCentre('corridor1').x - 6,
        z: roomCentre('corridor1').z,
        act: 'idle',
        face: 0,
        level: 1
    },
    {
        x: roomCentre('corridor1').x + 6,
        z: roomCentre('corridor1').z,
        act: 'idle',
        face: 0,
        level: 1
    },
    ...MEETING_ROOM_IDS.flatMap((id)=>MEETING_ROOMS[id].seats.slice(0, 2).map((s)=>({
                x: s.x,
                z: s.z,
                act: 'meeting',
                seated: true,
                face: faceToward(s.x, s.z, MEETING_TABLES[id].x, MEETING_TABLES[id].z),
                level: 1
            }))),
    {
        x: CEO_SUITE.bossChair.x,
        z: CEO_SUITE.bossChair.z,
        act: 'idle',
        seated: true,
        face: CEO_SUITE.bossChair.facing,
        level: 1
    },
    ...CEO_SUITE.guestChairs.map((g)=>({
            x: g.x,
            z: g.z,
            act: 'idle',
            seated: true,
            face: g.facing,
            level: 1
        })),
    ...[
        -1,
        0,
        1
    ].map((k)=>({
            x: CEO_SUITE.sofa3.x,
            z: CEO_SUITE.sofa3.z + k * (CEO_SUITE.sofa3.len / 3),
            act: 'idle',
            seated: true,
            face: CEO_SUITE.sofa3.facing,
            level: 1
        })),
    {
        x: CEO_SUITE.sofa1.x,
        z: CEO_SUITE.sofa1.z,
        act: 'idle',
        seated: true,
        face: CEO_SUITE.sofa1.facing,
        level: 1
    }
];
export const OPENINGS = [
    {
        x: DOOR.x,
        z: HALF_D,
        hw: 2.2,
        hd: 0.6,
        level: 0
    },
    ...ROOMS.filter((r)=>r.door).map((r)=>({
            ...r.door,
            level: r.level
        })),
    {
        x: (STAIRS.x1 + STAIRS.x2) / 2,
        z: (STAIRS.z1 + STAIRS.z2) / 2,
        hw: (STAIRS.x2 - STAIRS.x1) / 2,
        hd: (STAIRS.z2 - STAIRS.z1) / 2,
        level: 0
    },
    {
        x: (STAIRS.x1 + STAIRS.x2) / 2,
        z: (STAIRS.z1 + STAIRS.z2) / 2,
        hw: (STAIRS.x2 - STAIRS.x1) / 2,
        hd: (STAIRS.z2 - STAIRS.z1) / 2,
        level: 1
    }
];
const PLAQUE_Y = 1.7;
export const PLAQUE_T = 0.03;
export const PLAQUE_W = 1.9;
export const PLAQUE_H = 0.475;
const MEETING_SET = new Set(MEETING_ROOM_IDS);
const PLAQUE_AT = {
    dev: {
        x: -13.85 + PLAQUE_T / 2,
        z: -9.65,
        face: Math.PI / 2
    },
    mkt: {
        x: -13.85 + PLAQUE_T / 2,
        z: 4.15,
        face: Math.PI / 2
    },
    content: {
        x: -13.85 + PLAQUE_T / 2,
        z: 18.03,
        face: Math.PI / 2
    },
    leisure: {
        x: 13.85 - PLAQUE_T / 2,
        z: -0.3,
        face: -Math.PI / 2
    },
    pantry: {
        x: 13.85 - PLAQUE_T / 2,
        z: 4.3,
        face: -Math.PI / 2
    },
    ceo: {
        x: -25.03,
        z: -11.35 + PLAQUE_T / 2,
        face: 0
    },
    rinjani: {
        x: -16.8,
        z: -11.35 + PLAQUE_T / 2,
        face: 0
    },
    merapi: {
        x: -5.2,
        z: -11.35 + PLAQUE_T / 2,
        face: 0
    },
    bromo: {
        x: 3.5,
        z: -11.35 + PLAQUE_T / 2,
        face: 0
    },
    semeru: {
        x: 12.2,
        z: -11.35 + PLAQUE_T / 2,
        face: 0
    },
    cikurai: {
        x: 20.85,
        z: -11.35 + PLAQUE_T / 2,
        face: 0
    }
};
export const ROOM_PLAQUES = Object.keys(PLAQUE_AT).map((id)=>{
    const r = room(id);
    const at = PLAQUE_AT[id];
    return {
        id,
        text: MEETING_SET.has(id) ? `R. MEETING ${r.label}` : r.label,
        x: at.x,
        y: r.level * LEVEL_H + PLAQUE_Y,
        z: at.z,
        face: at.face,
        level: r.level
    };
});
export function layoutConflicts(list = FOOTPRINTS) {
    const solid = list.filter((f)=>f.kind !== 'wall' && f.kind !== 'seat' && f.h > 0.05);
    const out = [];
    for(let i = 0; i < solid.length; i++){
        for(let j = i + 1; j < solid.length; j++){
            const a = solid[i];
            const b = solid[j];
            if (a.level !== b.level) continue;
            const ox = a.hw + b.hw - Math.abs(a.x - b.x);
            const oz = a.hd + b.hd - Math.abs(a.z - b.z);
            if (ox > 0.02 && oz > 0.02) out.push({
                a: a.id,
                b: b.id,
                overlapX: ox,
                overlapZ: oz
            });
        }
    }
    return out;
}
export function blockingFootprints(list = FOOTPRINTS) {
    return list.filter((f)=>f.kind !== 'wall' && f.h > 0.5);
}
export const DAY_PALETTE = {
    floor: 0xe9deca,
    wall: 0xf8fbfd,
    deskTop: 0xf3f7f9,
    deskLeg: 0xa9b7c1,
    screen: 0x24343c,
    chair: 0x8397a4,
    rug: 0xa3c2ab,
    sofa: 0x83a7cc,
    wood: 0xc49b6c
};
export const NIGHT_PALETTE = {
    floor: 0xdcd2bc,
    wall: 0xeaf0f5,
    deskTop: 0xe9eff3,
    deskLeg: 0x9ba8b2,
    screen: 0x1e2f38,
    chair: 0x7d909c,
    rug: 0x96b7a0,
    sofa: 0x7a9dc0,
    wood: 0xbc9468
};
export function paletteFor(hour) {
    return hour >= 6 && hour < 18 ? DAY_PALETTE : NIGHT_PALETTE;
}
export const ROLE_COLORS = {
    ceo: 0xffd700,
    orchestrator: 0xf2b544,
    manager: 0xe8a33d,
    backend: 0x4fa3d1,
    frontend: 0x8f7ae5,
    qa: 0xe5799c,
    researcher: 0x4fc99a,
    devops: 0xd98b5a,
    marketing: 0xe05a5a,
    seo: 0x5ac8e0,
    content: 0xa5e05a,
    affiliator: 0xc05ae0
};
