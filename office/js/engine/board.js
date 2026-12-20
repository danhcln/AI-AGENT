// Chuyển từ Hermes Virtual Office (MIT) src/lib/office/board.ts @ 1d23350d7df734b551bea52167d02aeaf23158e2
// bằng scripts/port-engine.mjs (bỏ kiểu TypeScript, đổi import). Xem THIRD_PARTY_NOTICES.md.
import * as THREE from '../../vendor/three.module.js';
import { CSS2DObject } from '../../vendor/addons/renderers/CSS2DRenderer.js';
import { BOARD_COLUMNS, KANBAN_BOARD } from './layout.js';
export function columnOf(status) {
    switch(status){
        case 'running':
            return 1;
        case 'review':
            return 2;
        case 'done':
        case 'archived':
            return 3;
        default:
            return 0;
    }
}
export function buildBoardCards(board, onClick) {
    const root = document.createElement('div');
    root.className = 'vp-board-cards';
    const obj = new CSS2DObject(root);
    obj.position.set(0, 0, 0.09);
    board.add(obj);
    const grid = document.createElement('div');
    grid.className = 'vp-board-cols';
    grid.style.position = 'absolute';
    grid.style.left = '0';
    grid.style.top = '0';
    grid.style.display = 'flex';
    grid.style.gap = '6px';
    grid.style.transform = 'translate(-50%, -50%)';
    root.appendChild(grid);
    const headRow = document.createElement('div');
    headRow.className = 'vp-board-colheads';
    grid.appendChild(headRow);
    const bodyRow = document.createElement('div');
    bodyRow.className = 'vp-board-cols-row';
    grid.appendChild(bodyRow);
    for(let i = 0; i < BOARD_COLUMNS.length; i++){
        const head = document.createElement('div');
        head.className = 'vp-board-col';
        head.textContent = BOARD_COLUMNS[i];
        headRow.appendChild(head);
    }
    const columns = [];
    for(let i = 0; i < BOARD_COLUMNS.length; i++){
        const col = document.createElement('div');
        col.className = 'vp-board-cards-col';
        col.addEventListener('wheel', (e)=>{
            e.preventDefault();
            col.scrollTop += e.deltaY;
        });
        bodyRow.appendChild(col);
        columns.push(col);
    }
    let lastSignature = '';
    function render(tasks) {
        const signature = tasks.map((t)=>`${t.id}:${t.status}:${t.title}:${t.priority}`).sort().join('|');
        if (signature === lastSignature) return;
        lastSignature = signature;
        const scrolled = columns.map((c)=>c.scrollTop);
        for (const col of columns)col.textContent = '';
        const sorted = [
            ...tasks
        ].sort((a, b)=>(b.priority ?? 0) - (a.priority ?? 0) || (Date.parse(b.updatedAt || '') || 0) - (Date.parse(a.updatedAt || '') || 0));
        const perColumn = BOARD_COLUMNS.map(()=>[]);
        for (const t of sorted)perColumn[columnOf(t.status)].push(t);
        perColumn.forEach((list, i)=>{
            const col = columns[i];
            for (const t of list){
                const card = document.createElement('button');
                card.type = 'button';
                card.className = 'vp-board-card';
                card.dataset.status = [
                    'todo',
                    'triage',
                    'ready',
                    'scheduled',
                    'running',
                    'review',
                    'done',
                    'blocked',
                    'archived'
                ].includes(t.status) ? t.status : 'unknown';
                card.textContent = t.title;
                card.title = `${t.id} · ${t.status === 'done' ? 'klaim selesai' : t.status} · ${t.assignee || 'tanpa penanggung jawab'} — klik untuk ${t.status === 'done' ? 'memeriksa bukti' : 'detail'}`;
                card.addEventListener('click', (e)=>{
                    e.stopPropagation();
                    onClick(t.id);
                });
                col.appendChild(card);
            }
            if (!list.length) {
                const empty = document.createElement('div');
                empty.className = 'vp-board-empty';
                empty.textContent = '—';
                col.appendChild(empty);
            }
            col.scrollTop = scrolled[i] ?? 0;
        });
    }
    function setBoardSize(widthPx, heightPx) {
        const w = Math.max(180, Math.min(900, widthPx * 0.9));
        const h = Math.max(40, Math.min(420, heightPx * 0.66));
        grid.style.width = `${w}px`;
        for (const col of columns)col.style.maxHeight = `${h}px`;
    }
    return {
        render,
        setBoardSize,
        dispose: ()=>board.remove(obj)
    };
}
export { KANBAN_BOARD };
