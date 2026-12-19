# Dependencies and equipment

Phase 1 adds no npm package. Use Node 26 for repository tests, current desktop Edge or Chrome with workers, OffscreenCanvas, CompressionStream and IndexedDB for production. Use existing Clipper2 via contours and fflate for portable ZIP. No GPU inference service or hardware connection required.

Start testing on a 16 GB RAM workstation. A 600 dpi Letter raster alone is about 135 MB RGBA. Budget for temporary copies, base64 expansion and archive storage. Check browser quota and keep independent backups. Test high-volume batches before recommending a maximum.

Phase 2 trials need isolated Python environments, pinned model manifests, enough local disk for checkpoints and a measured GPU tier from the comparison. Prefer CPU baselines before buying hardware. Remote trials require approved private storage. Later qualification needs the actual Windows Design Space build, Maker 4, intended printer, mats, stock and calibrated measuring equipment.
