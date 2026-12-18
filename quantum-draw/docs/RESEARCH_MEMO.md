# Research Memo: Astra-Style Multimodal Video Physics Reconstruction vs. Physical Draw Identifiability

## 1. What GPT-6.3 Astra Demonstrated (Verified vs. Unverified, Dec 2026)
OpenAI released GPT-6.3 Astra on December 11, 2026, introducing native unified audio-video tokenization and adaptive temporal re-watching (revisiting short intervals of longer footage at higher frame rates). Public evaluations and technical analyses highlight three lessons:
1. **Verified Mechanisms:** Joint audio-impact + visual motion reasoning (e.g., OpenAI's 3D tennis ball reconstruction from single-camera footage + racket impact audio) genuinely exploits cross-modal constraints: acoustic impulse onsets narrow collision timestamps to millisecond precision while visual frames constrain planar positions.
2. **Unverified / Misinterpreted Viral Clips:** Viral December 2026 social clips claimed Astra could call a roulette pocket 4s early or identify a die hidden under an opaque cup. Independent frame audits exposed editing cuts in the roulette clip (ball/wheel angular velocities jumped discontinuously across a cut), and in controlled dice-under-cup clips Astra explicitly assigned `16.67%` (`1/6`) confidence—demonstrating that *post-roll collision acoustics constrain settled kinematics only weakly unless initial state and geometry are tightly observed*, and *cannot* defeat genuinely chaotic pre-drop mixing.
3. **Side-Channel Reconstructions:** Tests on obscured smartphone PIN typing (`4/5` within 10 tries), pen-top handwriting inference, and cross-cut shredded document reassembly reflect **deterministic geometric continuity**, not prediction of chaotic future randomness.

## 2. How Quantum Draw Analyzer Operationalizes Astra's Architecture (and Exceeds It)
Rather than relying on an opaque LLM API, our pipeline implements each physical inference primitive transparently, deterministically, and offline on CPU:
1. **Two-Pass Adaptive Rewind (`qd/frame_analyzer.py`):**
   - *Pass 1 (Sparse Scan, 5 fps + Full Audio Spectral Flux):* Locates the mixing chamber bounding circle via temporal motion energy, tracks bulk agitation speed, and identifies candidate ball-exit windows using chute motion + acoustic click peaks.
   - *Pass 2 (High-FPS Rewind, native 30/60 fps):* Re-decodes `[t_cand - 1.0s, t_cand + 2.5s]`, stabilizes crops, performs spherical-hemisphere digit template + HOG matching (`qd/ball_ocr.py`), and aggregates log-likelihoods weighted by Laplacian sharpness.
2. **Multi-Hypothesis 3D Physics Particle Filter (`qd/physics_sim.py`):**
   - Runs $M$ forward Monte Carlo simulations from observed mid-draw cutoff state $\hat{\mathbf{s}}(t_{\text{cut}})$ using rigid-sphere collisions + Coulomb friction + dual counter-rotating paddle dynamics (`gravity_mix` for Powerball's **Smartplay Halogen / Halogen II**) or upward air-jet drag/turbulence (`air_mix`).
   - Synthesizes expected collision-impulse envelopes $E_{\text{sim}}(t)$ and weights hypotheses via joint likelihood against the high-pass audio click envelope $E_{\text{obs}}(t)$ and post-cutoff visible trajectory residuals.
3. **Exit-Order & Machine-Era Stratification (`qd/rules_and_data.py`, `qd/forecaster.py`):**
   - Cross-checks video-extracted exit sequences against Texas Lottery drawn-order records and NY Open Data sorted results.
   - Separates `halogen_rubber` (`< 2020-09-30`) from `halogen2_foam` (`>= 2020-09-30`).

## 3. Physical Identifiability & Fundamental Accuracy Limits
1. **Chaotic Mixing Horizon ($\tau_L \approx 0.13\text{–}0.37\text{ s}$):** Inside an active mixing chamber ($d = 50\text{ mm}$, $D \approx 480\text{ mm}$, collision rate $\nu \approx 15\text{–}25\text{ s}^{-1}$), each curved collision amplifies positional uncertainty by $\sim 4\text{–}7\times$. Single-camera occlusion and unobservable spin destroy state predictability beyond roughly one-third of a second before a ball enters the low-collision capture funnel.
2. **Cross-Draw Independence & Machine Rotation:** Powerball randomly selects 2 of 4 machines and 1 of 4 white/red ball sets per drawing (Smartplay `<1%` set mass tolerance). Even a hypothetical `1%` mass defect produces `<0.11 sigma` signal over `1,447` draws, requiring `>10^6` draws for reliable statistical detection.
3. **Honest Consequence:** Video-physics simulation can identify exit candidates *shortly before capture* in a recorded/live feed once a ball enters the chute zone, and can audit exit-order uniformity across history, **but cannot reliably forecast future draws above uniform randomness (`1 in 292,201,338`) unless extreme hardware bias exists**. Our backtester enforces strict walk-forward scoring and reports exact statistical parity honestly.
