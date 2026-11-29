# 2D Doodle Motion Pipeline (`doodle-motion-pipeline`)

A local, procedural animation and motion pipeline designed to bring static 2D doodle illustrations and explainer assets to life.

---

## 🎯 Core Features

- **100% Local & Unlimited ($0.00 Cost):**
  - Uses native Python (`Pillow`, `NumPy`) and `FFmpeg`.
  - Zero external credit consumption, zero API quotas, and no subscription walls.
- **Context-Aware Motion Detection:**
  - Understands the story beat and character actions (e.g., walking, lifting/picking up an object, mood/atmosphere, gestures).
  - Automatically matches appropriate physical and kinematic models to the doodle.
- **Procedural Kinematics:**
  - **Limb / Joint Articulation:** Smooth rotational joint kinematics around arbitrary pivot points.
  - **Walking & Striding:** Double-peak hip bounce with continuous forward displacement and camera parallax tracking.
  - **Prop & Secondary Physics:** Pendulum oscillations for hanging tags, signs, cords, and lights.
  - **Environmental & Particle Effects:** Sine-wave aura breathing glow, dripping sweat, and line-boil sketch wobble.

---

## 📁 Project Structure

```
projects/doodle-motion-pipeline/
├── core/
│   ├── kinematics.py      # Pivot rotation, pendulum physics, stride bounce, breathing waves
│   ├── camera.py          # Dynamic Ken Burns zoom, directional tracking, and focus centering
│   └── segmenter.py       # Sprite isolation, alpha masks, and background texture inpainting
├── presets/
│   ├── walking.py         # Stride cycle, hip bounce, tag pendulum, and camera pan
│   ├── lifting.py         # Joint rotation (bicep curls, object lifting), sweat physics, focus zoom
│   └── atmospheric.py     # Aura glow breathing, swaying hanging lamps, dramatic push-ins
├── output/                # Rendered animations and MP4 masters
├── engine.py              # Central pipeline controller and FFmpeg encoder
└── README.md              # Pipeline documentation & architecture guide
```

---

## 🚀 Quickstart Example

```python
from doodle_motion_pipeline.core.kinematics import rotate_around_pivot
from doodle_motion_pipeline.core.camera import apply_camera
from doodle_motion_pipeline.engine import DoodleMotionEngine

# 1. Initialize engine (30 or 60 FPS)
engine = DoodleMotionEngine(fps=30)

# 2. Render frames using kinematics & presets
# (e.g. render_lifting_frame, render_walking_frame)

# 3. Compile final MP4
engine.encode_video(
    frame_pattern="temp_frames/frame_%04d.png",
    output_mp4="output/master_scene.mp4",
    crf=18
)
```

---

## 🎬 Verification Demo

A full 10-second proof-of-concept video was generated using frames from `SELF RESPECT`:
* [10s_motion_showcase.mp4](file:///C:/Users/Admin/Downloads/YouTube%20Video%20Saver/SELF%20RESPECT%20An%20Animated%20Short%20Film%20%5BD8T891uWpiE%5D/10s_motion_showcase.mp4)
  * **Scene 1 (0.0s – 3.3s):** Walking Stride + Tag Pendulum + Parallax Pan
  * **Scene 2 (3.3s – 6.6s):** Bicep Curl Reps + Forearm Joint Articulation + Sweat Physics
  * **Scene 3 (6.6s – 10.0s):** Shadow Entity Red Aura Breathing + Swaying Lamp
