#LESSONS.md — Post-Mortems & Technical Guardrails

Keep entries concise (3 lines max per item). Cap at 25 active rules; merge or prune obsolete ones.

1. Three.js (three@^0.187.0) & WebGL (src/keynote3d.ts)

• Deprecated APIs: Float32BufferGeometry does not exist. Always use new THREE.BufferGeometry() + .setAttribute("position", new THREE.BufferAttribute(new Float32Array(...), 3)).
• PBR Materials: clearcoat only exists on MeshPhysicalMaterial (limit to 1 hero mesh, never use transmission), never on MeshStandardMaterial.
• InstancedMesh Colors: When using inst.setColorAt(), set material color: 0xffffff, NEVER set vertexColors: true, and trigger if (inst.instanceColor) inst.instanceColor.needsUpdate = true;.
• Draw Range: geo.setDrawRange(0, count) requires an integer vertex/index count (Math.floor(progress * total)), never a 0..1 float.
• WebGL Re-opening: After renderer.forceContextLoss() and renderer.dispose() in destroyKeynote(), replace #keynoteCanvas with canvas.cloneNode(false) so subsequent openings never hit a dead WebGL context.
• Canvas 2D Fallback: Never use c2d.shadowBlur inside render loops (severe GPU/CPU bottleneck on Crostini). Always keep c2d.shadowBlur = 0.

2. CSS & DOM (css/overlays.css, index.html)

• Class Collisions: .kn-counter is already styled as a large hero display (clamp(2.6rem, 7vw, 4.2rem)). Use .kn-step-pill for compact 1 / 5 indicators.
• Progress Bars (#knBars): Animate .kn-bars span i via width: 100%; transform-origin: left center; transform: scaleX(0); transition: none; driven by JS requestAnimationFrame—never width: 0 or CSS transition: width.
• Visibility Lifecycle: Attach visibilitychange to document (not window) and track autoPausedByHidden so manual user pauses are not overridden on tab switch.

3. Service Worker & Routing (sw.js, Cloudflare Pages)

• Redirect Loops (ERR_TOO_MANY_REDIRECTS): Never cache redirected responses or serve stale navigation redirects in sw.js; ensure clean path resolution on Cloudflare Pages.
• Startup Exports: Any function imported in src/main.ts (e.g., holiday/keynote setup) must remain exported even when features are toggled off, or #splashScreen will freeze on boot.

4. Build, Memory & Agent Workflow (Crostini 4 GB RAM)

• Heap Limit: Always build with NODE_OPTIONS="--max-old-space-size=1024" npm run build to prevent Crostini OOM crashes.
• Context Protection: Never ask an agent to read large minified bundles (three.esm.min.js) or .git.
• Single-Agent Lock: Close one CLI agent completely and commit/stash WIP changes before launching another agent on the repo.
• GitHub Actions Heredoc: Never use node -e '...' in workflow run scripts — French apostrophes (l'onglet, d'erreur) break shell quoting. Always use node --input-type=module << 'EOF' ... EOF.
• Playwright Async Modals: #dConsent and #keynoteOverlay open asynchronously after #splashSkip (even if not visible yet). Always use waitFor({ state: "visible" }) rather than isVisible().
• #dHoliday opens on a fresh Playwright profile during festive season (15 déc–4 janv) and intercepts pointer events; close it via #holClose in E2E tests before opening #drawerToggle.
• Always close #dHoliday just before #drawerToggle click in CI to avoid locator.click timeouts.
