"""Cuts the background out of a picture with rembg (u2net, MIT), as the worker does.
Usage (in the worker's venv, or the TRELLIS.2 venv with rembg): cutout.py <picture> <out.png>"""
import sys

from PIL import Image

try:
    from hy3dgen.rembg import BackgroundRemover
except ImportError:  # the TRELLIS.2 venv: rembg itself, the same u2net cutout
    import rembg

    class BackgroundRemover:
        def __call__(self, image):
            return rembg.remove(image, session=rembg.new_session("u2net"))

picture = Image.open(sys.argv[1])
if picture.mode != "RGBA" or picture.getchannel("A").getextrema()[0] == 255:
    picture = BackgroundRemover()(picture.convert("RGB"))
picture.save(sys.argv[2])
print("cut out:", picture.size)
