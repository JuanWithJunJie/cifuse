const header = /^(│\s*)?Error:\s+(.+)$/;
const location = /^on (.+?\.tf(?:\.json)?) line ([1-9]\d{0,8})(?:, in (.+))?:$/;
const address = /^with (.+),$/;

// Terraform prints a short preamble before the source excerpt. Only accept a
// location inside that preamble, never a later unrelated line in the job.
export function terraformReader(all, {clean, stream, rules}) {
  const results = new Map();
  const rule = rules.find(entry => entry.id === 'terraform-error');
  for (let i = 0; i < all.length; i++) {
    if (!all[i].includes('Error')) continue;
    const start = header.exec(clean(all[i]));
    if (!start) continue;
    const prefix = stream(all[i]);
    let resource;
    for (let j = i + 1; j < Math.min(i + 9, all.length) && stream(all[j]) === prefix; j++) {
      const line = clean(all[j]);
      if (line && line.startsWith('│') !== Boolean(start[1])) break;
      const detail = line.replace(/^│\s*/, '');
      if (!detail) continue;
      const name = address.exec(detail);
      if (name && !resource) {
        resource = name[1];
        continue;
      }
      const site = location.exec(detail);
      if (!site) break;
      const path = site[1].replaceAll('\\', '/').replace(/^\.\//, '');
      const target = resource ?? site[3];
      // The shared numeric normalizer would collapse logs[0] and logs[1].
      // Keep instance keys and provider error codes, but ignore line movement
      // for a named resource. Distinguish unlabelled expressions by line.
      const message = start[2].replace(/\bRequest[ -]?ID:\s*[\w-]+/gi, 'RequestID: #');
      const identity = [path, target ?? Number(site[2]), message];
      results.set(i, {
        rule, code: null, path,
        evidence: path + ':' + site[2] + ' ' + (target ? target + ' — ' : '') + start[2],
        signature: rule.id + ':' + JSON.stringify(identity)
      });
      break;
    }
  }
  return results;
}
