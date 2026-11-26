// Conservative calculation intervention, not an uptime validator. Remove externally
// configured buffs, including PoB defaults absent from XML. Intrinsic providers
// still need action/uptime evidence before any gameplay certification.
export function conservativeProviderConfig(config, known) {
  const result = {};
  for (const [key, value] of Object.entries(config)) {
    if (!known.has(key)) continue;
    if (/^(condition|multiplier|buff|usePowerCharges|useFrenzyCharges|useEnduranceCharges)|shock|wither|scorch|brittle|sap|customMods|EnableBuffs|EnableCurses|Enable.*Aura|infusedChannellingInfusion/i.test(key)) {
      result[key] = typeof value === 'boolean' ? false : typeof value === 'number' ? 0 : '';
    }
  }
  return result;
}

export function withoutCustomModifierBlocks(xml) {
  return xml.replace(/<CustomModifierBlock\b[^>]*>[\s\S]*?<\/CustomModifierBlock>/g, '')
    .replace(/<CustomModifierBlock\b[^>]*\/>/g, '');
}
