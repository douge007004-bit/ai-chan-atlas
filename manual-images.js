// The catalogue keeps stable omitted-* IDs. Resolve only files present in this deployment.
(function () {
  function resolveMedia(manifest, paths) {
    const available = new Set(paths);
    const byId = new Map();
    for (const row of manifest.records) {
      if (!available.has(row.file)) continue;
      byId.set(row.id, {
        file: row.file,
        thumbFile: available.has(row.thumbFile) ? row.thumbFile : undefined,
        cutoutFile: available.has(row.cutoutFile) ? row.cutoutFile : undefined,
        creator: manifest.credits[row.group].author,
        licenseNote: manifest.credits[row.group].terms,
        originalSource: row.source,
        qa: row.qa
      });
    }
    return (atlas, report) => {
      if (!byId.size || !atlas) return;
      const known = new Set(report?.records.map(r => r.cutout));
      for (const c of atlas.characters) {
        for (const variant of c.variants) {
          const row = byId.get(variant.file);
          if (!row) continue;
          const { qa, ...fields } = row;
          Object.assign(variant, fields);
          if (report && row.cutoutFile && !known.has(row.cutoutFile)) {
            report.records.push({ file: row.file.split("/").pop(), cutout: row.cutoutFile,
              character: c.name, label: variant.label, ...qa });
            known.add(row.cutoutFile);
          }
        }
      }
      for (const key of ["couples", "memes", "derivatives", "realistic3d"]) {
        for (const item of atlas[key] || []) {
          const primary = byId.get(item.file);
          if (primary) {
            item.file = primary.file;
            item.thumbFile = primary.thumbFile;
            item.creator = primary.creator;
            item.originalSource = primary.originalSource;
          }
          if (!item.images?.some(id => byId.has(id))) continue;
          const useCutout = key === "couples" && item.displayMode !== "single-scene";
          item.thumbFiles = item.images.map((id, i) => byId.get(id)?.thumbFile || item.thumbFiles?.[i]);
          item.originalSources = item.images.map((id, i) => byId.get(id)?.originalSource || item.originalSources?.[i]);
          item.images = item.images.map(id => {
            const row = byId.get(id);
            return (useCutout && row?.cutoutFile) || row?.file || id;
          });
        }
      }
      if (report) {
        const { records, counts } = report;
        counts.total = records.length;
        counts.birefnet = records.filter(r => r.method.startsWith("birefnet")).length;
        counts.native = records.filter(r => r.method === "native-rgba").length;
        counts.manual = records.filter(r => r.method === "manual").length;
      }
    };
  }

  if (typeof module !== "undefined") {
    module.exports = resolveMedia;
    return;
  }
  async function load() {
    const offline = window.ATLAS_LOCAL_MEDIA;
    if (location.protocol !== "file:") {
      try {
        const options = { signal: AbortSignal.timeout(5000) };
        const [manifest, list] = await Promise.all([
          fetch("./data/manual-images.json", options).then(r => r.json()),
          fetch("./data/media-files.txt", options).then(r => r.text())
        ]);
        // An unprocessed Jekyll template on a plain static server has no path lines.
        const paths = list.split(/\r?\n/).map(s => s.trim().replace(/^\//, "")).filter(s => s.startsWith("assets/"));
        if (paths.length) return resolveMedia(manifest, paths);
      } catch {
        // The built-in catalogue and any local snapshot remain usable offline.
      }
    }
    return offline && resolveMedia(offline, offline.paths);
  }
  window.atlasMediaReady = load();
})();
