from __future__ import annotations

import math
from typing import Any

import numpy as np


def _make_initial_pack(
    n_balls: int,
    chamber_radius: float,
    ball_radius: float,
    rng: np.random.Generator,
    init_positions: np.ndarray | None = None,
    init_velocities: np.ndarray | None = None,
    pos_jitter: float = 0.002,
    vel_jitter: float = 0.08,
) -> tuple[np.ndarray, np.ndarray]:
    if init_positions is not None and init_positions.shape == (n_balls, 3):
        pos = init_positions.copy() + rng.normal(0.0, pos_jitter, size=(n_balls, 3))
    else:
        # Non-overlapping lattice inside sphere/cylinder
        pos = np.zeros((n_balls, 3), dtype=np.float64)
        idx = 0
        spacing = ball_radius * 2.25
        lim = int(math.ceil(chamber_radius / spacing))
        for ix in range(-lim, lim + 1):
            for iy in range(-lim, lim + 1):
                for iz in range(-lim, lim + 1):
                    if idx >= n_balls:
                        break
                    p = np.array([ix * spacing, iy * spacing, iz * spacing], dtype=np.float64)
                    if np.linalg.norm(p) <= chamber_radius - ball_radius * 1.3:
                        pos[idx] = p + rng.normal(0.0, ball_radius * 0.08, size=3)
                        idx += 1
        while idx < n_balls:
            cand = rng.uniform(-chamber_radius * 0.7, chamber_radius * 0.7, size=3)
            if np.linalg.norm(cand) <= chamber_radius - ball_radius * 1.5:
                pos[idx] = cand
                idx += 1

    if init_velocities is not None and init_velocities.shape == (n_balls, 3):
        vel = init_velocities.copy() + rng.normal(0.0, vel_jitter, size=(n_balls, 3))
    else:
        vel = rng.normal(0.0, 0.35, size=(n_balls, 3))
    return pos, vel


def simulate_single_rollout(
    n_balls: int,
    duration_sec: float,
    cfg: dict[str, Any],
    rng: np.random.Generator,
    init_positions: np.ndarray | None = None,
    init_velocities: np.ndarray | None = None,
    ball_mass_offsets: np.ndarray | None = None,
    gate_open_sec: float = 0.35,
    pos_jitter: float = 0.002,
    vel_jitter: float = 0.08,
) -> dict[str, Any]:
    """
    Runs one forward 3D rigid-sphere physics rollout under either:
      - 'gravity_mix': Smartplay Halogen / Halogen II dual counter-rotating paddle chamber
      - 'air_mix': cylindrical vessel with upward radial/axial air-jet field and suction chute
    Tracks ball capture order, collision timestamps, and acoustic impulse energy envelope.
    """
    pcfg = cfg["physics"]
    mode = str(pcfg["mode"])
    dt = float(pcfg["dt"])
    r_ch = float(pcfg["chamber_radius_m"])
    r_ball = float(pcfg["ball_radius_m"])
    m0 = float(pcfg["ball_mass_kg"])
    g = float(pcfg["gravity_mps2"])
    e_bb = float(pcfg["restitution"])
    e_w = float(pcfg["wall_restitution"])
    mu = float(pcfg["friction_coeff"])
    omega = float(pcfg["paddle_omega_rad_s"])
    u_jet = float(pcfg["air_jet_speed_mps"])
    u_turb = float(pcfg["air_turbulence_mps"])
    r_portal = float(pcfg["portal_radius_m"])

    masses = np.full(n_balls, m0, dtype=np.float64)
    if ball_mass_offsets is not None and len(ball_mass_offsets) == n_balls:
        masses = masses * (1.0 + ball_mass_offsets)

    pos, vel = _make_initial_pack(
        n_balls=n_balls,
        chamber_radius=r_ch,
        ball_radius=r_ball,
        rng=rng,
        init_positions=init_positions,
        init_velocities=init_velocities,
        pos_jitter=pos_jitter,
        vel_jitter=vel_jitter,
    )

    n_steps = max(1, int(round(duration_sec / dt)))
    env_hz = 100.0
    n_env_bins = max(1, int(math.ceil(duration_sec * env_hz)))
    impulse_env = np.zeros(n_env_bins, dtype=np.float64)

    active = np.ones(n_balls, dtype=bool)
    captured_order: list[int] = []
    captured_times: list[float] = []
    trajectory_snapshots: dict[float, np.ndarray] = {}
    snap_interval = 0.1
    next_snap = snap_interval

    diam = 2.0 * r_ball
    diam_sq = diam * diam
    rho_air = 1.225
    area = math.pi * r_ball * r_ball
    cd = 0.47
    turb_state = np.zeros((n_balls, 3), dtype=np.float64)

    for step in range(n_steps):
        t = step * dt
        env_bin = min(n_env_bins - 1, int(t * env_hz))

        # External forcing
        acc = np.zeros((n_balls, 3), dtype=np.float64)
        acc[:, 1] = -g

        if mode == "air_mix":
            # Cylindrical upward central jet + annular swirl + Ornstein-Uhlenbeck turbulence
            radial2 = pos[:, 0] ** 2 + pos[:, 2] ** 2
            sigma_jet = r_ch * 0.42
            u_up = u_jet * np.exp(-radial2 / (2.0 * sigma_jet * sigma_jet))
            swirl_x = -pos[:, 2] * (1.8 / max(r_ch, 1e-3))
            swirl_z = pos[:, 0] * (1.8 / max(r_ch, 1e-3))
            turb_state = 0.92 * turb_state + rng.normal(0.0, u_turb * math.sqrt(dt * 12.0), size=(n_balls, 3))
            u_air = np.column_stack([swirl_x, u_up, swirl_z]) + turb_state
            v_rel = u_air - vel
            v_mag = np.linalg.norm(v_rel, axis=1, keepdims=True)
            f_drag = 0.5 * rho_air * cd * area * v_mag * v_rel
            acc += f_drag / masses[:, None]
        else:
            # gravity_mix (Smartplay Halogen / Halogen II): dual counter-rotating paddle sweeps in x-y plane
            for sign_idx, ang_sign in enumerate((1.0, -1.0)):
                theta = ang_sign * omega * t + (sign_idx * math.pi * 0.5)
                nx, ny = math.cos(theta), math.sin(theta)
                # Distance of ball center to paddle bar passing through origin along (nx, ny)
                proj = pos[:, 0] * nx + pos[:, 1] * ny
                perp = -pos[:, 0] * ny + pos[:, 1] * nx
                z_span = np.abs(pos[:, 2]) <= (r_ch * 0.55)
                hit = active & z_span & (np.abs(proj) <= r_ch * 0.92) & (np.abs(perp) <= r_ball * 1.45)
                if np.any(hit):
                    # Paddle surface velocity perpendicular to arm
                    pad_vx = -ang_sign * omega * proj[hit] * ny
                    pad_vy = ang_sign * omega * proj[hit] * nx
                    kick_x = (pad_vx - vel[hit, 0]) * (1.0 + e_w) * 0.65
                    kick_y = (pad_vy - vel[hit, 1]) * (1.0 + e_w) * 0.65
                    vel[hit, 0] += kick_x
                    vel[hit, 1] += kick_y
                    vel[hit, 2] += rng.normal(0.0, 0.15, size=int(np.sum(hit)))
                    # Push outside paddle blade
                    sgn_perp = np.where(perp[hit] >= 0, 1.0, -1.0)
                    pos[hit, 0] -= sgn_perp * ny * r_ball * 0.35
                    pos[hit, 1] += sgn_perp * nx * r_ball * 0.35
                    impulse_env[env_bin] += float(np.sum(kick_x ** 2 + kick_y ** 2) * (m0 ** 2))

            # Mild rotational air drag
            vel[active] *= (1.0 - 0.15 * dt)

        # Symplectic Euler integration
        vel[active] += acc[active] * dt
        pos[active] += vel[active] * dt

        # Check capture portal once gate opens
        if t >= gate_open_sec and len(captured_order) < n_balls:
            if mode == "air_mix":
                # Top central suction chute
                in_portal = active & ((pos[:, 0] ** 2 + pos[:, 2] ** 2) <= r_portal ** 2) & (pos[:, 1] >= r_ch * 0.72)
            else:
                # Bottom gravity capture funnel
                in_portal = active & ((pos[:, 0] ** 2 + pos[:, 2] ** 2) <= r_portal ** 2) & (pos[:, 1] <= -r_ch * 0.74)
            if np.any(in_portal):
                cand_ids = np.where(in_portal)[0]
                for bid in cand_ids:
                    active[bid] = False
                    captured_order.append(int(bid + 1))
                    captured_times.append(round(t, 4))

        # Vectorized pairwise ball-ball collisions (active balls)
        act_idx = np.where(active)[0]
        n_act = len(act_idx)
        if n_act >= 2:
            pa = pos[act_idx]
            diff = pa[:, None, :] - pa[None, :, :]
            dist2 = np.sum(diff * diff, axis=2)
            iu, ju = np.triu_indices(n_act, k=1)
            hit_pairs = dist2[iu, ju] < diam_sq
            if np.any(hit_pairs):
                p_i = act_idx[iu[hit_pairs]]
                p_j = act_idx[ju[hit_pairs]]
                for bi, bj in zip(p_i, p_j):
                    delta = pos[bi] - pos[bj]
                    d = float(np.linalg.norm(delta))
                    if d < 1e-9:
                        n_vec = np.array([1.0, 0.0, 0.0], dtype=np.float64)
                    else:
                        n_vec = delta / d
                    rel_v = vel[bi] - vel[bj]
                    vn = float(np.dot(rel_v, n_vec))
                    overlap = diam - d
                    if overlap > 0:
                        pos[bi] += 0.5 * overlap * n_vec
                        pos[bj] -= 0.5 * overlap * n_vec
                    if vn < 0.0:
                        inv_m_sum = (1.0 / masses[bi]) + (1.0 / masses[bj])
                        j_imp = -(1.0 + e_bb) * vn / inv_m_sum
                        impulse_vec = j_imp * n_vec
                        vel[bi] += impulse_vec / masses[bi]
                        vel[bj] -= impulse_vec / masses[bj]
                        # Tangential friction damping
                        vt = rel_v - vn * n_vec
                        vt_norm = float(np.linalg.norm(vt))
                        if vt_norm > 1e-7:
                            jt = min(mu * j_imp, vt_norm / inv_m_sum)
                            t_vec = vt / vt_norm
                            vel[bi] -= (jt * t_vec) / masses[bi]
                            vel[bj] += (jt * t_vec) / masses[bj]
                        impulse_env[env_bin] += j_imp * j_imp

        # Chamber boundary reflection (spherical bowl for gravity_mix, cylinder for air_mix)
        if mode == "air_mix":
            r_xz = np.sqrt(pos[:, 0] ** 2 + pos[:, 2] ** 2)
            out_r = active & (r_xz > (r_ch - r_ball))
            if np.any(out_r):
                nx = pos[out_r, 0] / np.maximum(r_xz[out_r], 1e-9)
                nz = pos[out_r, 2] / np.maximum(r_xz[out_r], 1e-9)
                pos[out_r, 0] = nx * (r_ch - r_ball)
                pos[out_r, 2] = nz * (r_ch - r_ball)
                vn = vel[out_r, 0] * nx + vel[out_r, 2] * nz
                hit_out = vn > 0
                if np.any(hit_out):
                    idx_o = np.where(out_r)[0][hit_out]
                    vno = vn[hit_out]
                    vel[idx_o, 0] -= (1.0 + e_w) * vno * nx[hit_out]
                    vel[idx_o, 2] -= (1.0 + e_w) * vno * nz[hit_out]
                    impulse_env[env_bin] += float(np.sum((vno * masses[idx_o]) ** 2))
            # Top & bottom caps
            half_h = float(pcfg["chamber_height_m"]) * 0.5
            bot = active & (pos[:, 1] < -half_h + r_ball)
            if np.any(bot):
                pos[bot, 1] = -half_h + r_ball
                vel[bot, 1] = np.abs(vel[bot, 1]) * e_w
            top = active & (pos[:, 1] > half_h - r_ball)
            if np.any(top):
                pos[top, 1] = half_h - r_ball
                vel[top, 1] = -np.abs(vel[top, 1]) * e_w
        else:
            r_3d = np.linalg.norm(pos, axis=1)
            out_s = active & (r_3d > (r_ch - r_ball))
            if np.any(out_s):
                n_out = pos[out_s] / np.maximum(r_3d[out_s, None], 1e-9)
                pos[out_s] = n_out * (r_ch - r_ball)
                vn = np.sum(vel[out_s] * n_out, axis=1)
                approaching = vn > 0
                if np.any(approaching):
                    idx_o = np.where(out_s)[0][approaching]
                    n_app = n_out[approaching]
                    v_app = vn[approaching, None]
                    vel[idx_o] -= (1.0 + e_w) * v_app * n_app
                    impulse_env[env_bin] += float(np.sum((vn[approaching] * masses[idx_o]) ** 2))

        if t >= next_snap:
            trajectory_snapshots[round(next_snap, 2)] = pos.copy()
            next_snap += snap_interval

    # Convolve acoustic impulse train with exponentially decaying ball-click kernel (tau=18ms)
    tau_bins = max(1, int(0.018 * env_hz))
    k_t = np.arange(0, tau_bins * 4, dtype=np.float64)
    kernel = np.exp(-k_t / max(tau_bins, 1.0))
    synth_audio = np.convolve(impulse_env, kernel, mode="full")[:n_env_bins]
    if np.max(synth_audio) > 0:
        synth_audio = synth_audio / np.max(synth_audio)

    return {
        "captured_order": captured_order,
        "captured_times": captured_times,
        "first_captured": captured_order[0] if captured_order else None,
        "audio_envelope": synth_audio,
        "snapshots": trajectory_snapshots,
        "final_pos": pos,
    }


def run_particle_filter_inference(
    n_balls: int,
    duration_sec: float,
    cfg: dict[str, Any],
    seed: int,
    observed_audio_envelope: np.ndarray | None = None,
    observed_positions: dict[float, np.ndarray] | None = None,
    observed_first_exit_time: float | None = None,
    init_positions: np.ndarray | None = None,
    init_velocities: np.ndarray | None = None,
    ball_mass_offsets: np.ndarray | None = None,
    gate_open_sec: float = 0.25,
) -> dict[str, Any]:
    """
    Astra-style multi-hypothesis Monte Carlo physics simulator + joint audio-visual weighting.
    Returns posterior exit probability vector over balls 1..n_balls and best-matching rollout.
    """
    rng = np.random.default_rng(seed)
    pcfg = cfg["physics"]
    n_particles = int(pcfg["num_particles"])
    w_aud = float(pcfg["audio_weight"])
    w_vis = float(pcfg["visual_weight"])
    w_exit = float(pcfg["exit_time_weight"])

    log_weights = np.zeros(n_particles, dtype=np.float64)
    first_picks: list[int | None] = []
    audio_corrs: list[float] = []
    best_rollout: dict[str, Any] | None = None
    best_lw = -1e18

    for m in range(n_particles):
        roll = simulate_single_rollout(
            n_balls=n_balls,
            duration_sec=duration_sec,
            cfg=cfg,
            rng=rng,
            init_positions=init_positions,
            init_velocities=init_velocities,
            ball_mass_offsets=ball_mass_offsets,
            gate_open_sec=gate_open_sec,
        )
        lw = 0.0
        corr = 0.0
        if observed_audio_envelope is not None and len(observed_audio_envelope) > 4:
            sim_env = roll["audio_envelope"]
            L = min(len(sim_env), len(observed_audio_envelope))
            a = sim_env[:L] - np.mean(sim_env[:L])
            b = observed_audio_envelope[:L] - np.mean(observed_audio_envelope[:L])
            denom = (np.linalg.norm(a) * np.linalg.norm(b)) + 1e-9
            # Allow +/- 30ms lag tolerance
            max_c = float(np.dot(a, b) / denom)
            for lag in (-3, -2, -1, 1, 2, 3):
                if lag > 0 and L > lag:
                    c = float(np.dot(a[lag:], b[:-lag]) / ((np.linalg.norm(a[lag:]) * np.linalg.norm(b[:-lag])) + 1e-9))
                elif lag < 0 and L > -lag:
                    c = float(np.dot(a[:lag], b[-lag:]) / ((np.linalg.norm(a[:lag]) * np.linalg.norm(b[-lag:])) + 1e-9))
                else:
                    c = max_c
                max_c = max(max_c, c)
            corr = max_c
            lw += w_aud * corr

        if observed_positions:
            vis_err = 0.0
            cnt = 0
            for t_snap, obs_p in observed_positions.items():
                if t_snap in roll["snapshots"]:
                    sim_p = roll["snapshots"][t_snap]
                    # Compare tracked coordinates (or subset if partial observation)
                    k = min(len(obs_p), len(sim_p))
                    vis_err += float(np.mean(np.sum((sim_p[:k] - obs_p[:k]) ** 2, axis=1)))
                    cnt += 1
            if cnt > 0:
                lw -= w_vis * (vis_err / cnt)

        if observed_first_exit_time is not None and roll["captured_times"]:
            lw -= w_exit * abs(roll["captured_times"][0] - observed_first_exit_time)

        log_weights[m] = lw
        first_picks.append(roll["first_captured"])
        audio_corrs.append(corr)
        if lw > best_lw:
            best_lw = lw
            best_rollout = {
                "captured_order": roll["captured_order"][:6],
                "captured_times": roll["captured_times"][:6],
                "audio_corr": round(corr, 4),
            }

    log_weights -= np.max(log_weights)
    weights = np.exp(log_weights)
    weights /= np.sum(weights)
    ess = float(1.0 / np.sum(weights * weights))

    posterior = np.zeros(n_balls, dtype=np.float64)
    unassigned_w = 0.0
    for m, pick in enumerate(first_picks):
        if pick is not None and 1 <= pick <= n_balls:
            posterior[pick - 1] += weights[m]
        else:
            unassigned_w += weights[m]
    if unassigned_w > 0:
        posterior += unassigned_w / n_balls
    posterior /= np.sum(posterior)

    ranked = sorted(
        [(i + 1, round(float(posterior[i]), 6)) for i in range(n_balls)],
        key=lambda x: x[1],
        reverse=True,
    )
    return {
        "mode": pcfg["mode"],
        "num_particles": n_particles,
        "effective_sample_size": round(ess, 2),
        "mean_audio_corr": round(float(np.mean(audio_corrs)), 4),
        "posterior_probs": posterior.tolist(),
        "top_candidates": ranked[:10],
        "best_rollout": best_rollout,
    }
