import numpy as np
from PIL import Image, ImageEnhance, ImageFilter, ImageDraw
import math
import os
import shutil

def generate_super_cheer(cutout_path, out_webp_path, is_orange=False, n_frames=48, fps=24):
    print(f"Opening cutout {cutout_path}...", flush=True)
    raw_img = Image.open(cutout_path).convert('RGBA')
    bbox = raw_img.getbbox()
    cropped = raw_img.crop(bbox) if bbox else raw_img
    
    # Target height 420px
    target_h = 420
    target_w = int(cropped.width * (target_h / cropped.height))
    base = cropped.resize((target_w, target_h), Image.Resampling.LANCZOS)
    
    cw = int(target_w * 1.45)
    ch = int(target_h * 1.25)
    
    np.random.seed(42 if is_orange else 101)
    sparkles = []
    for _ in range(20):
        if is_orange:
            sx = np.random.uniform(0.15, 0.85) * target_w
            sy = np.random.uniform(0.35, 0.95) * target_h
        else:
            sx = np.random.uniform(0.05, 0.70) * target_w
            sy = np.random.uniform(0.25, 0.90) * target_h
        phase = np.random.uniform(0, math.pi * 2)
        size = np.random.uniform(5, 11)
        color = (255, 205, 60, 240) if is_orange else (120, 220, 255, 240)
        sparkles.append({'sx': sx, 'sy': sy, 'phase': phase, 'size': size, 'color': color})
    
    frames = []
    durations = [int(1000 / fps)] * n_frames
    
    for i in range(n_frames):
        t = (i / n_frames) * 2 * math.pi
        
        # 1. Dance Bounce (vertical inertia)
        bounce = -math.sin(t * 2) * 16.0
        
        # 2. Hip / Lateral sway
        sway = math.sin(t) * 15.0
        
        # 3. Dynamic tilt / rotation
        tilt = math.sin(t) * 5.0
        
        # 4. Squash & Stretch
        scale_y = 1.0 + 0.045 * math.sin(t * 2)
        scale_x = 1.0 - 0.030 * math.sin(t * 2)
        
        # 5. Pom-pom rapid shake vibration
        shake_x = math.sin(t * 6) * 3.5
        shake_y = math.cos(t * 6) * 2.5
        
        cur_w = max(10, int(target_w * scale_x))
        cur_h = max(10, int(target_h * scale_y))
        char_scaled = base.resize((cur_w, cur_h), Image.Resampling.BILINEAR)
        char_rot = char_scaled.rotate(tilt, resample=Image.Resampling.BICUBIC, expand=True)
        
        # Shimmer on metallic pom-poms & uniform
        shimmer = 1.0 + 0.14 * math.sin(t * 4)
        enhancer = ImageEnhance.Brightness(char_rot)
        lit_char = enhancer.enhance(shimmer)
        
        frame = Image.new('RGBA', (cw, ch), (0, 0, 0, 0))
        
        center_x = (cw - lit_char.width) / 2 + sway + shake_x
        bottom_y = ch - lit_char.height - 30 + bounce + shake_y
        px = int(center_x)
        py = int(bottom_y)
        
        # Ground shadow on podium
        shadow_w = int(target_w * 0.75 * (1.0 - 0.15 * math.sin(t * 2)))
        shadow_h = int(22 * (1.0 - 0.15 * math.sin(t * 2)))
        shadow_alpha = int(140 * (1.0 - 0.25 * max(0.0, -bounce / 16.0)))
        
        shadow_img = Image.new('RGBA', (cw, ch), (0, 0, 0, 0))
        s_draw = ImageDraw.Draw(shadow_img)
        shadow_cx = cw / 2 + sway * 0.4
        shadow_cy = ch - 22
        s_draw.ellipse(
            [shadow_cx - shadow_w / 2, shadow_cy - shadow_h / 2,
             shadow_cx + shadow_w / 2, shadow_cy + shadow_h / 2],
            fill=(0, 0, 0, shadow_alpha)
        )
        shadow_blurred = shadow_img.filter(ImageFilter.GaussianBlur(radius=6))
        frame.paste(shadow_blurred, (0, 0), shadow_blurred)
        
        # Paste character
        frame.paste(lit_char, (px, py), lit_char)
        
        # Sparkle glints
        sparkle_img = Image.new('RGBA', (cw, ch), (0, 0, 0, 0))
        sp_draw = ImageDraw.Draw(sparkle_img)
        
        for sp in sparkles:
            sp_alpha = math.sin(t * 4 + sp['phase'])
            if sp_alpha > 0.4:
                alpha = int(255 * ((sp_alpha - 0.4) / 0.6))
                s_sz = sp['size'] * (0.8 + 0.4 * sp_alpha)
                sp_x = px + sp['sx'] * (cur_w / target_w) + shake_x * 1.5
                sp_y = py + sp['sy'] * (cur_h / target_h) + shake_y * 1.5
                c = sp['color'][:3] + (alpha,)
                
                sp_draw.line([(sp_x - s_sz, sp_y), (sp_x + s_sz, sp_y)], fill=c, width=2)
                sp_draw.line([(sp_x, sp_y - s_sz), (sp_x, sp_y + s_sz)], fill=c, width=2)
                sp_draw.ellipse([(sp_x - 2, sp_y - 2), (sp_x + 2, sp_y + 2)], fill=(255, 255, 255, alpha))
        
        frame.paste(sparkle_img, (0, 0), sparkle_img)
        frames.append(frame)
        
    os.makedirs(os.path.dirname(out_webp_path), exist_ok=True)
    frames[0].save(
        out_webp_path,
        save_all=True,
        append_images=frames[1:],
        duration=durations,
        loop=0,
        optimize=True,
        lossless=False,
        quality=90,
        method=4
    )
    print(f"Generated {out_webp_path}: {len(frames)} frames, canvas={(cw, ch)}", flush=True)

if __name__ == '__main__':
    art_dir = r"C:\Users\HOME\.gemini\antigravity\brain\cdf2c223-d97b-48cc-ae9b-c69e90b3d605"
    static_img = r"C:\Cricket_Live_Dashboard\static\images"
    root_img = r"C:\Cricket_Live_Dashboard\images"
    
    blue_cutout = os.path.join(art_dir, "cheer_ref_blue_cutout.png")
    orange_cutout = os.path.join(art_dir, "cheer_ref_orange_cutout.png")
    
    # Generate animated WebP for Left cheerleader (Blue Outfit with Blue/Silver pom-poms)
    blue_webp = os.path.join(static_img, "cheerleader_ref_blue.webp")
    generate_super_cheer(blue_cutout, blue_webp, is_orange=False)
    
    # Generate animated WebP for Right cheerleader (Orange Outfit with Orange pom-poms)
    orange_webp = os.path.join(static_img, "cheerleader_ref_orange.webp")
    generate_super_cheer(orange_cutout, orange_webp, is_orange=True)
    
    # Copy to cheerleader_dance_1.webp and cheerleader_dance_2.webp (static and root images)
    dance1_static = os.path.join(static_img, "cheerleader_dance_1.webp")
    dance2_static = os.path.join(static_img, "cheerleader_dance_2.webp")
    shutil.copyfile(blue_webp, dance1_static)
    shutil.copyfile(orange_webp, dance2_static)
    print(f"Copied to {dance1_static} and {dance2_static}", flush=True)
    
    os.makedirs(root_img, exist_ok=True)
    dance1_root = os.path.join(root_img, "cheerleader_dance_1.webp")
    dance2_root = os.path.join(root_img, "cheerleader_dance_2.webp")
    shutil.copyfile(blue_webp, dance1_root)
    shutil.copyfile(orange_webp, dance2_root)
    print(f"Copied to {dance1_root} and {dance2_root}", flush=True)
    
    # Also save copies for cheer_blue and cheer_orange directly
    shutil.copyfile(blue_webp, os.path.join(root_img, "cheerleader_ref_blue.webp"))
    shutil.copyfile(orange_webp, os.path.join(root_img, "cheerleader_ref_orange.webp"))
    print("All cheerleader assets synchronized successfully!", flush=True)
