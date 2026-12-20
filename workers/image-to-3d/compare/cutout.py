"""Cuts the background out of a picture with rembg (u2net, MIT), as the worker does.
Usage (in the worker's venv): cutout.py <picture> <out.png>"""
import sys

from hy3dgen.rembg import BackgroundRemover
from PIL import Image

picture = Image.open(sys.argv[1])
if picture.mode != "RGBA" or picture.getchannel("A").getextrema()[0] == 255:
    picture = BackgroundRemover()(picture.convert("RGB"))
picture.save(sys.argv[2])
print("cut out:", picture.size)
