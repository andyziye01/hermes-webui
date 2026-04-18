"""
Tests for the Pixel Office frontend (sections 8-9 of
openspec/changes/add-dashboards-and-pixel-office/tasks.md).

Three layers:
  1. Scaffold — all files exist + OpenClaw MIT attribution + banned-phrase lint
  2. HTML wiring — scripts loaded in the right order, panel container exists
  3. Engine behaviour — Node subprocess eval of the pure logic
     (tile-map BFS, state machine, surface-bridge cap, animOffset).
"""
import pathlib
import shutil
import subprocess
import textwrap

import pytest

REPO_ROOT = pathlib.Path(__file__).parent.parent.resolve()
PIXEL_DIR = REPO_ROOT / "static" / "pixel"

NODE = shutil.which("node")
requires_node = pytest.mark.skipif(NODE is None, reason="node not available")


# ── 1. Scaffold ────────────────────────────────────────────────────────────

def test_pixel_module_files_exist():
    expected = [
        "engine/tile-map.js",
        "engine/state.js",
        "engine/characters.js",
        "engine/renderer.js",
        "engine/game-loop.js",
        "sprites.js",
        "surface-bridge.js",
        "pixel-office.js",
    ]
    for rel in expected:
        p = PIXEL_DIR / rel
        assert p.is_file(), f"static/pixel/{rel} missing"


def test_pixel_files_attribute_openclaw():
    """Engine files referencing OpenClaw logic must credit the MIT source."""
    required = (
        "engine/tile-map.js",
        "engine/state.js",
        "engine/characters.js",
        "engine/renderer.js",
        "engine/game-loop.js",
    )
    for rel in required:
        text = (PIXEL_DIR / rel).read_text(encoding="utf-8")
        assert "OpenClaw" in text and "MIT" in text, \
            f"{rel} must attribute OpenClaw (MIT) in a header comment"


def test_pixel_no_runtime_perception_phrasing():
    banned = (
        "currently running",
        "waiting for your reply",
        "agent is running",
        "is running tool",
    )
    for js in PIXEL_DIR.rglob("*.js"):
        text = js.read_text(encoding="utf-8").lower()
        for phrase in banned:
            assert phrase not in text, \
                f"banned phrase {phrase!r} appears in {js.relative_to(REPO_ROOT)}"


# ── 2. HTML wiring ─────────────────────────────────────────────────────────

def test_index_html_loads_pixel_scripts_in_correct_order():
    """Load order must satisfy the dependency chain (sprites + tile-map before
    state, state before renderer, all before surface-bridge + entry)."""
    html = (REPO_ROOT / "static" / "index.html").read_text(encoding="utf-8")
    required = [
        "static/pixel/engine/tile-map.js",
        "static/pixel/sprites.js",
        "static/pixel/engine/characters.js",
        "static/pixel/engine/state.js",
        "static/pixel/engine/renderer.js",
        "static/pixel/surface-bridge.js",
        "static/pixel/engine/game-loop.js",
        "static/pixel/pixel-office.js",
    ]
    positions = []
    for path in required:
        idx = html.find(path)
        assert idx >= 0, f"index.html missing <script> for {path}"
        positions.append(idx)
    assert positions == sorted(positions), \
        "pixel script tags must appear in declared dependency order"


def test_index_html_has_pixel_canvas_wrap():
    html = (REPO_ROOT / "static" / "index.html").read_text(encoding="utf-8")
    assert 'id="pixelCanvasWrap"' in html
    assert 'id="mainPixel"' in html


def test_pixel_engine_never_uses_setAgentTool():
    """Design D9: no runtime-state field. setAgentTool() (from OpenClaw) must
    not appear — the engine is driven by state (working/waiting/idle) only."""
    for js in PIXEL_DIR.rglob("*.js"):
        text = js.read_text(encoding="utf-8")
        assert "setAgentTool(" not in text, \
            f"setAgentTool() reference in {js.relative_to(REPO_ROOT)} — forbidden (design D9)"


def test_pixel_office_sse_sends_credentials():
    text = (PIXEL_DIR / "pixel-office.js").read_text(encoding="utf-8")
    assert "withCredentials: true" in text or "withCredentials:true" in text


# ── 3. Engine logic via Node subprocess ────────────────────────────────────

def _run_node_with_pixel(test_body: str, files: list[pathlib.Path]) -> subprocess.CompletedProcess:
    """Concatenate pixel files into one script so their IIFEs share a window."""
    bundle = (
        "const window = { HermesPixel: {} };\n"
        "globalThis.window = window;\n"
    )
    for f in files:
        bundle += f"// ──── {f.relative_to(REPO_ROOT)} ────\n"
        bundle += f.read_text(encoding="utf-8") + "\n"
    bundle += "// ──── test body ────\n" + test_body
    return subprocess.run([NODE, "-e", bundle], capture_output=True, text=True, timeout=10)


@requires_node
def test_tile_map_bfs_via_node():
    """Port of OpenClaw tileMap.ts: BFS must return a shortest path and
    handle the "no path" case."""
    body = textwrap.dedent(r"""
        const TM = window.HermesPixel.TileMap;
        const map = TM.buildDefaultLayout(5, 5);
        // Without blocks, path from (1,1) to (3,3) should be 4 moves.
        const path1 = TM.findPath(1, 1, 3, 3, map, new Set());
        if (path1.length !== 4) {
            console.error('E1', path1.length); process.exit(1);
        }
        // Blocked tile forcing detour
        const blocked = new Set(['2,1', '2,2']);
        const path2 = TM.findPath(1, 1, 3, 1, map, blocked);
        if (path2.length === 0) { console.error('E2 no path'); process.exit(1); }
        // Blocked goal returns empty
        const path3 = TM.findPath(1, 1, 2, 2, map, new Set(['2,2']));
        if (path3.length !== 0) { console.error('E3', path3.length); process.exit(1); }
        // Same start/end returns empty
        const path4 = TM.findPath(1, 1, 1, 1, map, new Set());
        if (path4.length !== 0) { console.error('E4', path4.length); process.exit(1); }
        // isWalkable respects walls
        if (TM.isWalkable(0, 0, map, new Set())) { console.error('E5 wall walkable'); process.exit(1); }
        if (!TM.isWalkable(2, 2, map, new Set())) { console.error('E6 floor not walkable'); process.exit(1); }
        console.log('OK');
    """)
    result = _run_node_with_pixel(body, [PIXEL_DIR / "engine" / "tile-map.js"])
    assert result.returncode == 0, f"node exit {result.returncode}: stdout={result.stdout} stderr={result.stderr}"
    assert result.stdout.strip() == "OK"


@requires_node
def test_character_anim_offset_via_node():
    body = textwrap.dedent(r"""
        const { animOffset, CharacterState } = window.HermesPixel.Characters;
        // Walk bob: frame 0 -> dy=-1, frame 1 -> dy=0
        const w0 = animOffset(CharacterState.WALK, 0);
        const w1 = animOffset(CharacterState.WALK, 1);
        if (w0.dy !== -1 || w1.dy !== 0) { console.error('walk'); process.exit(1); }
        // Type shake: frame 0 -> dx=-1, frame 2 -> dx=1
        const t0 = animOffset(CharacterState.TYPE, 0);
        const t2 = animOffset(CharacterState.TYPE, 2);
        if (t0.dx !== -1 || t2.dx !== 1) { console.error('type'); process.exit(1); }
        // Idle: zero offset
        const i = animOffset(CharacterState.IDLE, 7);
        if (i.dx !== 0 || i.dy !== 0) { console.error('idle'); process.exit(1); }
        console.log('OK');
    """)
    result = _run_node_with_pixel(body, [PIXEL_DIR / "engine" / "characters.js"])
    assert result.returncode == 0, f"stdout={result.stdout} stderr={result.stderr}"
    assert result.stdout.strip() == "OK"


@requires_node
def test_office_state_adds_and_removes_surface_via_node():
    """Integration: addAgentBySource creates one character, removeAgentBySource
    deletes it, setAgentStateBySource mutates desiredState.
    """
    body = textwrap.dedent(r"""
        const office = window.HermesPixel.OfficeState.create();
        if (office.getCharacters().length !== 0) { console.error('E1'); process.exit(1); }
        const id = office.addAgentBySource('telegram', 'Telegram');
        if (typeof id !== 'number') { console.error('E2'); process.exit(1); }
        if (office.getCharacters().length !== 1) { console.error('E3'); process.exit(1); }
        if (office.getCharacterBySource('telegram').label !== 'Telegram') { console.error('E4'); process.exit(1); }
        // Idempotent re-add
        const id2 = office.addAgentBySource('telegram', 'Telegram');
        if (id !== id2) { console.error('E5 non-idempotent'); process.exit(1); }
        // State transition
        office.setAgentStateBySource('telegram', 'idle');
        if (office.getCharacterBySource('telegram').desiredState !== 'idle') { console.error('E6'); process.exit(1); }
        // Remove
        office.removeAgentBySource('telegram');
        if (office.getCharacters().length !== 0) { console.error('E7'); process.exit(1); }
        // Advance update() a bunch of frames to ensure no crash
        const id3 = office.addAgentBySource('webui', 'WebUI');
        for (let i = 0; i < 100; i++) office.update(0.016);
        console.log('OK');
    """)
    result = _run_node_with_pixel(body, [
        PIXEL_DIR / "engine" / "tile-map.js",
        PIXEL_DIR / "sprites.js",
        PIXEL_DIR / "engine" / "characters.js",
        PIXEL_DIR / "engine" / "state.js",
    ])
    assert result.returncode == 0, f"stdout={result.stdout} stderr={result.stderr}"
    assert result.stdout.strip() == "OK"


@requires_node
def test_surface_bridge_caps_at_eight_via_node():
    """Design D3 / D7: >8 surfaces collapse into a single '+N' overflow."""
    body = textwrap.dedent(r"""
        const office = window.HermesPixel.OfficeState.create();
        const surfaces = [];
        for (let i = 0; i < 10; i++) {
            surfaces.push({ source: 's' + i, state: 'working', last_active_ts: 1000 + i });
        }
        window.HermesPixel.SurfaceBridge.sync(surfaces, office);
        const all = office.getCharacters();
        const overflow = all.filter(c => c.source === '__overflow__');
        const normal = all.filter(c => c.source !== '__overflow__');
        if (normal.length !== 8) { console.error('E1 want 8, got', normal.length); process.exit(1); }
        if (overflow.length !== 1) { console.error('E2 want 1 overflow, got', overflow.length); process.exit(1); }
        if (overflow[0].label !== '+2') { console.error('E3 label', overflow[0].label); process.exit(1); }
        // Reduce to 5 surfaces → overflow should disappear
        window.HermesPixel.SurfaceBridge.sync(surfaces.slice(0, 5), office);
        if (office.getCharacterBySource('__overflow__')) { console.error('E4 overflow not removed'); process.exit(1); }
        if (office.getCharacters().length !== 5) { console.error('E5'); process.exit(1); }
        // Offline surfaces are removed
        surfaces[0].state = 'offline';
        window.HermesPixel.SurfaceBridge.sync(surfaces.slice(0, 5), office);
        if (office.getCharacterBySource('s0')) { console.error('E6 offline not removed'); process.exit(1); }
        console.log('OK');
    """)
    result = _run_node_with_pixel(body, [
        PIXEL_DIR / "engine" / "tile-map.js",
        PIXEL_DIR / "sprites.js",
        PIXEL_DIR / "engine" / "characters.js",
        PIXEL_DIR / "engine" / "state.js",
        PIXEL_DIR / "surface-bridge.js",
    ])
    assert result.returncode == 0, f"stdout={result.stdout} stderr={result.stderr}"
    assert result.stdout.strip() == "OK"
