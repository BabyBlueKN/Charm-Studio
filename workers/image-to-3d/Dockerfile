# Image for a RunPod Serverless queue endpoint (handler.py) or a Pod (server.py).
# Code only: the Hunyuan3D-2 and TripoSG weights are downloaded at first start into HF_HOME, which should be a
# network volume (/runpod-volume) so later starts skip the download.
FROM runpod/pytorch:2.4.0-py3.11-cuda12.4.1-devel-ubuntu22.04
ENV PYTHONUNBUFFERED=1 HF_HOME=/runpod-volume/charm-image-to-3d/hf U2NET_HOME=/runpod-volume/charm-image-to-3d/u2net
WORKDIR /app
COPY requirements.txt install.sh ./
RUN bash install.sh /opt/Hunyuan3D-2 /opt/TripoSG
COPY pipeline.py project.py server.py handler.py ./
# Serverless by default; a Pod overrides the command with: python server.py
CMD ["python", "-u", "handler.py"]
