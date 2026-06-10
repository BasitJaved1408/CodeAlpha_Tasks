from PIL import Image
import cv2
import numpy as np
import sys

def convert_webp_to_mp4(input_file, output_file):
    print(f"Loading {input_file}...")
    try:
        img = Image.open(input_file)
    except Exception as e:
        print(f"Failed to open image: {e}")
        return

    frames = []
    try:
        while True:
            frame = img.copy().convert("RGB")
            # Convert RGB to BGR for OpenCV
            open_cv_image = np.array(frame)[:, :, ::-1].copy()
            frames.append(open_cv_image)
            img.seek(img.tell() + 1)
    except EOFError:
        pass

    if not frames:
        print("No frames found!")
        return

    print(f"Found {len(frames)} frames. Converting...")
    height, width, layers = frames[0].shape
    
    # Use mp4v codec
    fourcc = cv2.VideoWriter_fourcc(*'mp4v')
    out = cv2.VideoWriter(output_file, fourcc, 10.0, (width, height))
    
    for frame in frames:
        out.write(frame)
    
    out.release()
    print(f"Success! Saved to {output_file}")

if __name__ == "__main__":
    convert_webp_to_mp4("app_recording.webp", "app_recording.mp4")
