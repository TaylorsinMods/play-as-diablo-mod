// v0.4: Diablo model on Barbarian, with the Barbarian's move list remapped to Diablo's animations.
function tryRead(p) { try { return D2RMM.readJson(p) || null; } catch (e) { return null; } }
function rootComp(unit) {
  for (const e of unit.entities) for (const c of e.components) if (c.state_machine_filename) return c;
  return null;
}
const toPath = p => p.replace(/^data\//, '').replace(/\//g, '\\');
const barb = tryRead('hd\\character\\player\\barbarian.json');
const diablo = tryRead('hd\\character\\enemy\\diablo.json');
if (!barb || !diablo) throw new Error('Could not read barbarian.json or diablo.json');
const barbSM = tryRead(toPath(rootComp(barb).state_machine_filename));
const diabloSM = tryRead(toPath(rootComp(diablo).state_machine_filename));
if (!barbSM || !diabloSM) throw new Error('Could not read state machines');

const D = 'data/hd/character/enemy/diablo/animation/';
function pick(action) {
  const a = action.toLowerCase();
  const rules = [
    [/^dead$/, 'dead'], [/death/, 'death'], [/knockback/, 'knockback'], [/gethit/, 'gethit'],
    [/block|additive_shield/, 'block'], [/kick/, 'attack3'],
    // v5.1: Leap uses his run-up, run and landing instead of his Cold Touch move (no blue hands)
    [/leap_windup|leap_rise/, 'runstart'], [/leap_air/, 'run'], [/leap_land/, 'neutral'],
    [/doubleswing|attack1/, 'attack1'], [/attack2|throw/, 'attack2'],
    [/arctic|inferno|cast/, 'cast'], [/whirlwind|skill1/, 'skill1'], [/skill2|leap/, 'skill2'],
    [/skill3/, 'skill3'], [/skill4/, 'skill4'],
    [/start_run/, 'runstart'], [/run/, 'run'], [/walk|turn/, 'walk'],
    [/fidget/, 'fidget'],
  ];
  for (const [re, n] of rules) if (re.test(a)) return n;
  return 'neutral';
}
const stripWeapon = n => n.replace(/^[a-z0-9]{2,4}_/, '');
let mapped = 0;
const spinAnims = [];
for (const item of barbSM.animations) {
  const action = stripWeapon(item.name);
  // v4.3: Whirlwind = Diablo's claw swipe on a loop (the Barbarian spin can't play on Diablo's skeleton).
  // v5.8: Whirlwind = alternating claw swipes (see the Whirlwind state below)
  if (/whirlwind/.test(action.toLowerCase())) { item.filename = D + 'attack1.animation'; mapped++; continue; }
  item.filename = D + pick(action) + '.animation';
  mapped++;
}
barbSM.dependencies.animations = diabloSM.dependencies.animations.concat(spinAnims);
// v4.2: Lightning Breath (Bash slot, channelled like Inferno) plays Diablo's real lightning pose:
// he leans in with his hands up (cast_start) and holds it while the beam fires (cast_loop).
{
  for (const item of barbSM.animations) {
    const a = stripWeapon(item.name).toLowerCase();
    if (/(inferno|arctic_blast)_start/.test(a)) item.filename = D + 'cast_start.animation';
    if (/(inferno|arctic_blast)_loop/.test(a)) item.filename = D + 'cast_loop.animation';
  }
  barbSM.animations.push({ type: 'AnimationItem', name: 'diab_cast_start', filename: D + 'cast_start.animation' });
  barbSM.animations.push({ type: 'AnimationItem', name: 'diab_cast_loop', filename: D + 'cast_loop.animation' });
  const wcs = ['hth', '1hs', '1ht', 'stf', '2hs', '2ht', '1js', '1jt', '1ss', '1st', 'bow', 'xbw', 'ht1', 'ht2'];
  const bind = n => { const o = {}; for (const w of wcs) o[w] = [n]; return o; };
  let nextId = Math.max(...barbSM.states.map(st => st.stateId || 0)) + 1;
  const bashId = 126;
  // v4.8: Cold Touch (Double Swing slot, cast) plays his real Cold Touch move (skill2, blue hands);
  // Diablo's Charge (Double Throw slot, charge sequence) plays his real charge: run start, lean-in run, lunge.
  barbSM.animations.push({ type: 'AnimationItem', name: 'diab_skill2', filename: D + 'skill2.animation' });
  barbSM.animations.push({ type: 'AnimationItem', name: 'diab_runstart', filename: D + 'runstart.animation' });
  barbSM.animations.push({ type: 'AnimationItem', name: 'diab_charge_run', filename: D + 'run.animation' });
  barbSM.animations.push({ type: 'AnimationItem', name: 'diab_runattack1', filename: D + 'runattack1.animation' });
  // The HD game picks skill moves by (mode 18, skill id), even for plain casts: Cold Touch is in the Double Swing slot (133).
  for (const st of barbSM.states) if (st.modeId === 18 && st.skillIndex === 133) st.animationBindings = bind('diab_skill2');
  // Whirlwind (151): left claw, right claw, on a loop (the game cycles through a list, like Zeal)
  barbSM.animations.push({ type: 'AnimationItem', name: 'diab_attack1', filename: D + 'attack1.animation' });
  barbSM.animations.push({ type: 'AnimationItem', name: 'diab_attack2', filename: D + 'attack2.animation' });
  for (const st of barbSM.states) if (st.modeId === 18 && st.skillIndex === 151) {
    const o = {}; for (const w of wcs) o[w] = ['diab_attack1', 'diab_attack2']; st.animationBindings = o;
  }
  // Bone Prison sits in the Leap Attack slot (143): play his real Bone Prison move (skill3).
  barbSM.animations.push({ type: 'AnimationItem', name: 'diab_skill3', filename: D + 'skill3.animation' });
  for (const st of barbSM.states) if (st.modeId === 18 && st.skillIndex === 143) st.animationBindings = bind('diab_skill3');
  barbSM.states = barbSM.states.filter(st => st.skillIndex !== 140);
  const seqTpl = barbSM.states.find(st => st._name === 'SKILL_INFERNO_P1');
  [['diab_charge_run', 0, 0], ['diab_runattack1', 1, 1], ['diab_runattack1', 2, 1]].forEach(([anim, step, loops]) => {
    const c = JSON.parse(JSON.stringify(seqTpl));
    c.skillIndex = 140; c.stepIndex = step; c.loopCount = loops;
    c.stateId = Math.max(...barbSM.states.map(st => st.stateId || 0)) + 1;
    c.name = 'DiabloCharge_' + step; c._name = 'SKILL_DIABLOCHARGE_' + step; c.animationBindings = bind(anim);
    barbSM.states.push(c);
  });
  for (const st of barbSM.states.filter(st => st.skillIndex === 41 && /INFERNO_P[12]/.test(st._name || ''))) {
    const loop = /P2/.test(st._name);
    st.animationBindings = bind(loop ? 'diab_cast_loop' : 'diab_cast_start');
    const c = JSON.parse(JSON.stringify(st));
    c.skillIndex = bashId; c.stateId = Math.max(...barbSM.states.map(x => x.stateId || 0)) + 1; c.name = 'DiabloLightning_' + (loop ? 'Loop' : 'Start'); c._name = 'SKILL_LIGHTNINGBREATH_' + (loop ? 'P2' : 'P1');
    barbSM.states.push(c);
  }
}
const newSM = 'data/hd/character/player/barbarian_as_diablo_sm.json';
D2RMM.writeJson(toPath(newSM), barbSM);

// v1.0: armour no longer makes Diablo vanish. His body only existed for "no armour", so make it always show.
for (const e of diablo.entities) {
  if (e.name === 'entity_torso') e.components = e.components.filter(c => c.type !== 'UnitPartComponent');
  // v4.8: his hand glow pieces only showed with empty hands; keep them on so Cold Touch can light them up
  if (e.name === 'entity_right_hand' || e.name === 'entity_left_hand') e.components = e.components.filter(c => c.type !== 'UnitPartComponent');
}
// Hide worn gear (weapons, shields, helms) by shrinking every attachment slot.
{
  const hidden = {};
  for (let i = 0; i < 16; i++) hidden[String(i)] = { type: 'Transform', name: 'hide_slot_' + i,
    translation: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 0.0001, y: 0.0001, z: 0.0001 } };
  diablo.entities[0].components = diablo.entities[0].components.filter(c => c.type !== 'DefaultAttachmentTransformComponent');
  diablo.entities[0].components.push({ type: 'DefaultAttachmentTransformComponent',
    name: 'entity_root_DefaultAttachmentTransform', defaultTransforms: hidden });
}
const rc = rootComp(diablo);
rc.state_machine_filename = newSM;
diablo.dependencies.json = diablo.dependencies.json.map(j =>
  /state_machine/.test(j.path) ? { path: newSM } : j);
D2RMM.writeJson('hd\\character\\player\\barbarian.json', diablo);
console.log('Diablo Barbarian v0.5: gear hidden, remapped ' + mapped + ' animations');

// v0.8: Diablo in Chaos Sanctuary uses the real player Barbarian model.
{
  const map = { death:'death', neutral:'neutral', walk:'walk', gethit:'gethit', attack1:'attack1', block:'block',
    cast:'cast', skill1:'whirlwind', dead:'dead', knockback:'knockback', run:'run', attack2:'kick',
    skill2:'leap_air_attack', skill3:'throw', skill4:'skill1', runstart:'start_run', runattack1:'attack1',
    cast_start:'cast', cast_loop:'cast', attack3:'kick', fidget:'fidget_01' };
  const barbFiles = {};
  for (const a of barbSM.animations) barbFiles[a.name] = a.filename; // barbSM still holds originals? (overwritten above) -> use fresh read
  const freshBarbSM = tryRead(toPath(rootComp(barb).state_machine_filename));
  const files = {}; for (const a of freshBarbSM.animations) files[a.name] = a.filename;
  const sm = JSON.parse(JSON.stringify(diabloSM));
  for (const a of sm.animations) {
    const want = 'hth_' + (map[a.name] || 'neutral');
    a.filename = files[want] || files['hth_neutral'];
  }
  sm.dependencies.animations = [...new Set(sm.animations.map(a => a.filename))].map(p => ({ path: p }));
  const smPath = 'data/hd/character/enemy/playerbarb_state_machine.json';
  D2RMM.writeJson(toPath(smPath), sm);
  const unit = JSON.parse(JSON.stringify(barb));
  const drop = /AimLayers|EquipmentAnimationLayers|EnableEquipmentAnimationLayer|LookAtAnimationControl|TraversalAnimation/;
  unit.entities[0].components = unit.entities[0].components.filter(c => !drop.test(c.type));
  rootComp(unit).state_machine_filename = smPath;
  unit.dependencies.json = (unit.dependencies.json || []).filter(j => !/state_machine/.test(j.path)).concat([{ path: smPath }]);
  unit.dependencies.animations = sm.dependencies.animations;
  D2RMM.writeJson('hd\\character\\enemy\\playerbarb.json', unit);
  const monsters = tryRead('hd\\character\\monsters.json');
  for (const k of Object.keys(monsters)) if (/^diablo$/i.test(k)) monsters[k] = 'playerbarb';
  D2RMM.writeJson('hd\\character\\monsters.json', monsters);
  console.log('Chaos Sanctuary boss now uses the player Barbarian model');
}
// v1.1: Diablo-style skills on the Barbarian tree, built from player skills that work for players,
// using Diablo's own missiles/visuals where possible. Keeps Shout, Battle Orders, Battle Command.
function tryTsv(p) { try { const t = D2RMM.readTsv(p); return t && t.rows && t.rows.length ? t : null; } catch (e) { return null; } }
for (const XL of ['global\\excel\\', 'global\\excel\\base\\']) {
  if (!tryTsv(XL + 'skills.txt')) { console.log('no ' + XL + 'skills.txt'); continue; }

  const skills = D2RMM.readTsv(XL + 'skills.txt');
  const descs = (tryTsv(XL + 'skilldesc.txt') || tryTsv('global\\excel\\skilldesc.txt'));
  const strs = tryRead('local\\lng\\strings\\skills.json');
  // Cold Touch, Fire Wall, Charge and Bone Prison are Diablo's real skill rows (his own code, missiles and summons),
  // cast with the plain cast move (his special moves stop players' skills from firing).
  // Fire Ring = Diablo's fire ring code (same function as his DiabFire) with his diabfire missiles.
  // Lightning Breath = channelled, with his diablight missiles.
  const TUNE = {
    'Bash':         { dmg: 'Inferno',   el: 'ltng', syn: ['Double Swing', 'Double Throw'] },
    'Double Swing': { dmg: 'Ice Blast', el: 'frze', syn: ['Bash'], desc: 'Ice Blast' },
    'Concentrate':  { dmg: 'Fire Ball', el: 'fire', syn: ['Stun', 'Berserk'], desc: 'Fire Ball' },
    'Stun':         { dmg: 'Fire Wall', el: 'fire', syn: ['Concentrate', 'Berserk'], desc: 'Fire Wall' },
    'Double Throw': { charge: true, syn: ['Leap Attack'] },
    'Leap Attack':  { desc: 'Bone Prison' },
  };
  const SYNPCT = 10; // every synergy: +10% per point
  const synSum = list => '(' + list.map(n => "skill('" + n + "'.blvl)").join('+') + ')';
  const plan = [
    ['Bash', 'Inferno', { srvmissilea: 'diablight', srvmissileb: 'diablight', srvmissilec: 'diablight', cltmissilea: 'diablight', cltmissileb: 'diablight', EType: 'ltng', EDmgSymPerCalc: '', calc1: '40', stsound: 'diablo_laser_cast' }, 'Lightning Breath'],
    ['Double Swing', 'DiabCold', null, 'Cold Touch'],
    ['Concentrate', 'Nova', { srvmissilea: 'diabfire', srvmissileb: 'diabfire', srvmissilec: 'diabfire', cltmissilea: 'diabfire', castoverlay: '', stsound: 'diablo_fire_cast', ItemCastSound: '', EType: 'fire', EMin: '20', EMax: '50', EDmgSymPerCalc: '' }, 'Fire Ring'],
    ['Stun', 'DiabWall', null, 'Fire Wall'],
    ['Double Throw', 'Charge', { stsound: 'diablo_run', itypea1: '' }, "Diablo's Charge"],
    ['Leap Attack', 'DiabPrison', null, 'Bone Prison'],
  ];
  const keep = new Set(['skill', '*Id', 'Id', 'charclass', 'skilldesc', 'reqlevel', 'maxlvl', 'reqskill1', 'reqskill2', 'reqskill3',
    'skpoints', 'leftskill', 'rightskill', 'InTown', 'InGame', 'passive', '*eol']);
  const missileCols = skills.headers.filter(h => /missile/i.test(h));
  for (const [slot, donorName, diabName, nm] of plan) {
    const dst = skills.rows.find(r => r.skill === slot && r.charclass === 'bar');
    const donor = skills.rows.find(r => r.skill === donorName);
    if (!dst || !donor) { console.error('skip ' + slot + ' <- ' + donorName); continue; }
    for (const h of skills.headers) if (!keep.has(h)) dst[h] = donor[h];
    // Diablo's own missiles don't fire from players, so use the normal effects, and cast with the plain cast move.
    // Use Diablo's own skill animation where the player has a matching move (his Skill1 = fire ring / fire wall),
    // so his effects play; otherwise use his cast.
    if (diabName) Object.assign(dst, diabName);
    if (slot === 'Bash' || slot === 'Double Throw') {
      // Lightning Breath channels like Inferno: one continuous beam while held. Keep Inferno's channel sequence and mana.
      dst.weapsel = '';
    } else {
      dst.anim = 'SC'; dst.seqtrans = ''; dst.seqanim = ''; dst.seqnum = ''; dst.weapsel = '';
      dst.mana = '8'; dst.lvlmana = '1'; dst.manashift = '8';
    }
    dst.rightskill = '1'; dst.passive = ''; dst.InGame = '1'; dst.InTown = '';
    // v4.6: damage that grows with skill level, plus synergies (like the Sorceress's skills).
    const T = TUNE[slot];
    if (T) {
      const dmgFrom = T.dmg && skills.rows.find(r => r.skill === T.dmg);
      if (dmgFrom) for (const h of skills.headers) if (/^(HitShift|EMin|EMax|EMinLev\d|EMaxLev\d|ELen|ELevLen\d)$/.test(h)) dst[h] = dmgFrom[h];
      if (T.el) dst.EType = T.el;
      if (T.syn) { dst.EDmgSymPerCalc = synSum(T.syn) + '*par8'; dst.Param8 = String(SYNPCT); }
      if (T.charge) { dst.calc1 = 'ln34+' + synSum(T.syn) + '*par8'; dst.EDmgSymPerCalc = ''; dst.Param8 = String(SYNPCT); }
    }
    const d = descs.rows.find(r => r.skilldesc === dst.skilldesc);
    // Skill tooltip lines: use the donor's lines (none for Diablo's monster skills) instead of the Barbarian's.
    if (d) {
      const descSkill = (T && T.desc) ? skills.rows.find(r => r.skill === T.desc) : donor;
      const dd = descSkill && descSkill.skilldesc && descs.rows.find(r => r.skilldesc === descSkill.skilldesc);
      for (const col of descs.headers) if (/^(desc|dsc)/i.test(col)) d[col] = dd ? dd[col] : '';
      // the donor's synergy lines name the wrong skills; the synergy goes in the description text instead
      for (const col of descs.headers) if (/^dsc3/i.test(col)) d[col] = '';
      // v4.7: real synergy section, like Berserk's ("X Receives Bonuses From: Y: +15% Fire Damage per Level")
      if (T && T.syn) {
        const key = T.charge ? 'Damplev' : ({ fire: 'Firedplev', ltng: 'Ltngdplev', cold: 'Colddplev', frze: 'Colddplev' })[T.el];
        if (key) {
          Object.assign(d, { dsc3line1: '40', dsc3texta1: 'Sksyn', dsc3textb1: 'skillname' + dst['*Id'], dsc3calca1: '2' });
          T.syn.forEach((n, i) => {
            const synRow = skills.rows.find(r => r.skill === n && r.charclass === 'bar');
            if (synRow) Object.assign(d, { ['dsc3line' + (i + 2)]: '76', ['dsc3texta' + (i + 2)]: key,
              ['dsc3textb' + (i + 2)]: 'skillname' + synRow['*Id'], ['dsc3calca' + (i + 2)]: 'par8' });
          });
        }
      }
    }
    if (d && Array.isArray(strs)) for (const col of ['str name', 'str short', 'str long', 'str alt']) {
      const e = strs.find(x => x.Key === d[col]);
      if (e) for (const lang of Object.keys(e)) if (/^[a-z]{2}[A-Z]{2}$/.test(lang)) e[lang] = col === 'str name' ? nm : "Diablo's power";
    }
    console.log(slot + ' -> ' + nm + ' (based on ' + donorName + ')');
  }
  // v6.1: every Barbarian skill (including Diablo's skills on the Barbarian tree) costs a flat 3 mana
  for (const r of skills.rows) {
    if (r.charclass !== 'bar' || r.passive === '1') continue;
    r.mana = '3'; r.lvlmana = '0'; r.manashift = '8';
    if ('minmana' in r) r.minmana = '3';
  }
  D2RMM.writeTsv(XL + 'skills.txt', skills); console.log('wrote ' + XL + 'skills.txt');
  D2RMM.writeTsv(XL + 'skilldesc.txt', descs);
  if (Array.isArray(strs)) D2RMM.writeJson('local\\lng\\strings\\skills.json', strs);
}

// v4.9: Diablo's own missiles take a damage curve that grows with skill level, plus synergies.
// (v4.6's player copies of the missiles did damage but had no graphics, so the originals are tuned instead.
//  The Barbarian boss in Chaos uses these too, at his own skill level, without synergies.)
const MTUNE = { diabfire: ['Fire Ball', ['Stun', 'Berserk']], diablight: ['Inferno', ['Double Swing', 'Double Throw']], diabwall: ['Fire Wall', ['Concentrate', 'Berserk']] };
for (const XL of ['global\\excel\\', 'global\\excel\\base\\']) {
  const ms = tryTsv(XL + 'missiles.txt'), sk = tryTsv(XL + 'skills.txt');
  if (!ms || !sk) continue;
  for (const [mis, [donorName, syn]] of Object.entries(MTUNE)) {
    const r = ms.rows.find(x => x.Missile === mis), d = sk.rows.find(x => x.skill === donorName);
    if (!r || !d) continue;
    r.HitShift = d.HitShift; r.EType = d.EType || r.EType; r.EMin = d.EMin; r.EMax = d.EMax;
    for (let i = 1; i <= 5; i++) { r['MinELev' + i] = d['EMinLev' + i]; r['MaxELev' + i] = d['EMaxLev' + i]; }
    if (ms.headers.includes('EDmgSymPerCalc')) r.EDmgSymPerCalc = '(' + syn.map(n => "skill('" + n + "'.blvl)").join('+') + ')*10';
  }
  D2RMM.writeTsv(XL + 'missiles.txt', ms);
}

// Restore v1.9's fire effect file edit (Fire Wall showed while this was in place).
{
  const p = 'hd\\missiles\\ground_fire_big.json';
  const j = tryRead(p);
  if (j) {
    const src = j.entities.find(e => e.components.some(c => c.type === 'UnitSourceSkillFilterComponent' && c.sourceSkill === 'DiabFire'));
    if (src) {
      const copy = JSON.parse(JSON.stringify(src));
      copy.name = 'entity_vfx_diabloFire_player_900000001'; copy.id = 900000001;
      for (const c of copy.components) { c.name = c.name + '_p'; if (c.type === 'UnitSourceSkillFilterComponent') c.sourceSkill = 'Concentrate'; }
      j.entities.push(copy);
      // Fire Wall (Howl slot) uses the working player fire wall, drawn with Diablo's own wall flames.
      const wall = JSON.parse(JSON.stringify(src));
      wall.name = 'entity_vfx_diabloWall_player_900000002'; wall.id = 900000002;
      for (const c of wall.components) {
        c.name = c.name + '_w';
        if (c.type === 'UnitSourceSkillFilterComponent') c.sourceSkill = 'Howl';
        if (c.type === 'VfxDefinitionComponent') c.filename = 'data/hd/vfx/particles/missiles/diabwall/vfx_diabwall.particles';
      }
      j.entities.push(wall);
      j.dependencies.particles.push({ path: 'data/hd/vfx/particles/missiles/diabwall/vfx_diabwall.particles' });
      D2RMM.writeJson(p, j);
    }
  }
}

// Hide weapons and shields held by the Barbarian (Diablo has no hand bones, so they fall to his feet).
// Each item's HD file has a per-class attachment override; class 4 = Barbarian. Shrink it to nothing.
// Dropped items on the ground are not affected.
{
  const it = tryRead('hd\\items\\items.json');
  let n = 0;
  if (it) {
    for (const o of it) for (const k of Object.keys(o)) {
      const asset = o[k] && o[k].asset; if (!asset) continue;
      const rel = asset.replace(/\//g, '\\');
      for (const pre of ['hd\\items\\weapon\\', 'hd\\items\\armor\\']) {
        const p = pre + rel + '.json';
        const j = tryRead(p); if (!j || !j.entities) continue;
        const root = j.entities[0];
        let ov = root.components.find(c => c.type === 'OverrideAttachmentTransformComponent');
        if (!ov) { ov = { type: 'OverrideAttachmentTransformComponent', name: 'entity_root_OverrideAttachmentTransform', playerClassTransforms: {} }; root.components.push(ov); }
        ov.playerClassTransforms = ov.playerClassTransforms || {};
        ov.playerClassTransforms['4'] = { type: 'Transform', name: 'entity_root_OverrideAttachmentTransform_playerClassTransforms_Barbarian',
          translation: { x: 0, y: -50, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 0.0001, y: 0.0001, z: 0.0001 } };
        D2RMM.writeJson(p, j); n++; break;
      }
    }
  }
  console.log('Hidden held items for Barbarian: ' + n);
}

// v3.1: Act bosses and two super uniques use real player class models.
{
  const monsters = tryRead('hd\\character\\monsters.json');
  function playerBoss(cls, bossId) {
    const unitP = tryRead('hd\\character\\player\\' + cls + '.json');
    const g = monsters && monsters[bossId];
    const bossUnit = g && tryRead('hd\\character\\enemy\\' + g + '.json');
    if (!unitP || !bossUnit) { console.log('skip ' + cls + ' as ' + bossId + ' (graphic ' + g + ')'); return false; }
    const pSM = tryRead(toPath(rootComp(unitP).state_machine_filename));
    const bSM = tryRead(toPath(rootComp(bossUnit).state_machine_filename));
    if (!pSM || !bSM) { console.log('skip ' + cls + ': no state machine'); return false; }
    const files = {}; for (const a of pSM.animations) files[a.name] = a.filename;
    const caster = /sorceress|necromancer/.test(cls);
    const tries = n => {
      if (/^death/.test(n)) return ['death'];
      if (/^dead/.test(n)) return ['dead', 'death'];
      if (/gethit|knockback/.test(n)) return ['gethit'];
      if (/block/.test(n)) return ['block', 'gethit'];
      if (/runstart|start_run/.test(n)) return ['start_run', 'run'];
      if (/run/.test(n)) return ['run', 'walk'];
      if (/walk/.test(n)) return ['walk'];
      if (/cast/.test(n)) return ['cast'];
      if (/attack3/.test(n)) return ['kick', 'attack2', 'attack1'];
      if (/attack2/.test(n)) return ['attack2', 'attack1'];
      if (/attack/.test(n)) return ['attack1'];
      if (/skill/.test(n)) return caster ? ['cast'] : ['attack2', 'attack1'];
      if (/fidget/.test(n)) return ['fidget_01', 'fidget', 'neutral'];
      return ['neutral'];
    };
    const sm = JSON.parse(JSON.stringify(bSM));
    for (const a of sm.animations) {
      const f = tries(a.name.toLowerCase()).map(t => files['hth_' + t]).find(Boolean);
      a.filename = f || files['hth_neutral'];
    }
    sm.dependencies.animations = [...new Set(sm.animations.map(a => a.filename))].map(p => ({ path: p }));
    const name = 'player' + cls;
    const smPath = 'data/hd/character/enemy/' + name + '_state_machine.json';
    D2RMM.writeJson(toPath(smPath), sm);
    const unit = JSON.parse(JSON.stringify(unitP));
    const drop = /AimLayers|EquipmentAnimationLayers|EnableEquipmentAnimationLayer|LookAtAnimationControl|TraversalAnimation/;
    unit.entities[0].components = unit.entities[0].components.filter(c => !drop.test(c.type));
    rootComp(unit).state_machine_filename = smPath;
    unit.dependencies.json = (unit.dependencies.json || []).filter(j => !/state_machine/.test(j.path)).concat([{ path: smPath }]);
    unit.dependencies.animations = sm.dependencies.animations;
    D2RMM.writeJson('hd\\character\\enemy\\' + name + '.json', unit);
    return name;
  }
  if (monsters) {
    for (const [cls, id] of [['amazon', 'andariel'], ['paladin', 'duriel'], ['sorceress', 'mephisto'], ['necromancer', 'baalcrab']]) {
      const n = playerBoss(cls, id);
      if (n) { monsters[id] = n; console.log(id + ' now uses the ' + cls + ' model'); }
    }
    // Super uniques share their monster type with normal monsters, so give each its own copy of that type first.
    for (const XL of ['global\\excel\\', 'global\\excel\\base\\']) {
      const ms = tryTsv(XL + 'monstats.txt'), ms2 = tryTsv(XL + 'monstats2.txt'), sut = tryTsv(XL + 'superuniques.txt');
      if (!ms || !ms2 || !sut) { console.log('no monster tables in ' + XL); continue; }
      const hc = ms.headers.find(h => /hcidx/i.test(h));
      let next = Math.max(...ms.rows.map(r => Number(r[hc]) || 0)) + 1;
      for (const [suName, cls, newId] of [['Megaflow Rectifier', 'assassin', 'su_eldritch'], ['Siege Boss', 'druid', 'su_shenk']]) {
        const row = sut.rows.find(r => r.Superunique === suName || r.Name === suName);
        if (!row) { console.log('no superunique ' + suName); continue; }
        const base = ms.rows.find(r => r.Id === row.Class);
        const base2 = base && ms2.rows.find(r => r.Id === base.MonStatsEx);
        if (!base || !base2) { console.log('no base for ' + suName); continue; }
        if (!ms.rows.find(r => r.Id === newId)) {
          const r1 = Object.assign({}, base, { Id: newId, MonStatsEx: newId }); if (hc) r1[hc] = String(next++);
          // Only the boss changes: his group spawns as the normal monster type.
          if (!r1.minion1) r1.minion1 = base.Id;
          ms.rows.push(r1);
          ms2.rows.push(Object.assign({}, base2, { Id: newId }));
        }
        if (!monsters[newId]) monsters[newId] = monsters[base.Id];
        row.Class = newId;
        if (XL === 'global\\excel\\') {
          const n = playerBoss(cls, newId);
          if (n) { monsters[newId] = n; console.log(suName + ' now uses the ' + cls + ' model'); }
        }
      }
      D2RMM.writeTsv(XL + 'monstats.txt', ms); D2RMM.writeTsv(XL + 'monstats2.txt', ms2); D2RMM.writeTsv(XL + 'superuniques.txt', sut);
    }
    D2RMM.writeJson('hd\\character\\monsters.json', monsters);
  }
}

// v3.5: Diablo skill icons (painted into the Barbarian icon sheet: Bash, Stun, Double Swing, Howl, Taunt, Leap Attack).
D2RMM.copyFile('hd\\global\\ui\\spells\\barbarian', 'hd\\global\\ui\\spells\\barbarian', true);

// v5.2: Select Hero Class screen: Diablo's face over the Barbarian's head, a red X over every other class.
D2RMM.copyFile('hd\\global\\ui\\diablolobby', 'hd\\global\\ui\\diablolobby', true);
{
  const p = 'global\\ui\\layouts\\charactercreatepanelhd.json';
  const j = tryRead(p);
  if (j) {
    // positions are relative to the screen centre (this panel is anchored at x 0.5), in 3840x2160 units
    const heads = { Amazon: [-1326, 763], Assassin: [-972, 794], Necromancer: [-611, 726], Paladin: [182, 753],
      Sorceress: [536, 809], Warlock: [877, 753], Druid: [1337, 712] };
    const kids = [{ type: 'ImageWidget', name: 'DiabloFace', fields: { rect: { x: -391, y: 568 }, filename: 'diablolobby\\diablo_face' } }];
    for (const [cls, [x, y]] of Object.entries(heads))
      kids.push({ type: 'ImageWidget', name: 'NoClass_' + cls, fields: { rect: { x: x - 70, y: y + 150 - 70 }, filename: 'diablolobby\\red_x' } });
    j.children = (j.children || []).filter(c => !/^(DiabloLobby|DiabloFace|NoClass_)/.test(c.name));
    const cam = j.children.findIndex(c => c.type === 'Camera3DWidget');
    j.children.splice(cam + 1, 0, ...kids);
    D2RMM.writeJson(p, j);
    console.log('Select Hero Class: Diablo face + red Xs added');
  }
}

// v5.3: character list screen: Diablo's face over the selected character's head (big, centre of the screen).
{
  const p = 'global\\ui\\layouts\\characterselectpanelhd.json';
  const j = tryRead(p);
  if (j) {
    j.children = (j.children || []).filter(c => c.name !== 'DiabloFaceBig');
    // this panel is anchored to the right edge (x 1), so x is measured back from the right
    j.children.unshift({ type: 'ImageWidget', name: 'DiabloFaceBig', fields: { rect: { x: 1548 - 3840, y: 131 }, filename: 'diablolobby\\diablo_face_big' } });
    D2RMM.writeJson(p, j);
  }
}

// v5.9: Tristram swarm. Max monster density and lots of champion/unique packs in Tristram (all difficulties).
for (const XL of ['global\\excel\\', 'global\\excel\\base\\']) {
  const lv = tryTsv(XL + 'levels.txt');
  if (!lv) continue;
  const row = lv.rows.find(r => r.Name === 'Tristram' || r.LevelName === 'Tristram');
  if (!row) { console.log('no Tristram row in ' + XL); continue; }
  for (const h of lv.headers) {
    if (/^MonDen/i.test(h)) row[h] = '10000';
    if (/^MonUMin/i.test(h)) row[h] = '25';
    if (/^MonUMax/i.test(h)) row[h] = '30';
  }
  D2RMM.writeTsv(XL + 'levels.txt', lv);
  console.log('Tristram swarm set in ' + XL);
}

// v6.0: test character. Adds a ready-to-play level 90 Barbarian "test" (Hell + all waypoints, all skill points free)
// to the mod's save folder on install, unless a character called "test" already exists there.
{
  const B64 = 'VapVqmAAAABZAwAA1DrdWQAAAAB0ZXN0AAAAAAAAAAAAAAAAIAoAAAQQHloAAAAAgYYra////////wAA//8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP//AAD//wAA//8AAP//AAD//wAAAAAAAAAAAAAAAAAAAAAAAP//////////////////////////////////////////AACAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEAAABXb28hBgAAACoBAQABEAEQARABEAEQARABAAEAARABEAEQARABEAEQAQABAAEQARABEAEQARABEAEAAQABEAEQARABAAAAAAAAAAEAAAAAAAEQARABEAEQARABEAGAAAAAAAAAAAAAAAAAAQABEAEQARABEAEQARABAAEAARABEAEQARABEAEQAQABAAEQARABEAEQARABEAEAAQABEAEQARABAAAAAAAAAAEAAAAAAAEQARABEAEQARABEAGAAAAAAAAAAAAAAAAAAQABEAEQARABEAEQARABAAEAARABEAEQARABEAEQAQABAAEQARABEAEQARABEAEAAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAV1MBAAAAUAACAf////9/AAAAAAAAAAAAAAAAAAAAAAACAf////9/AAAAAAAAAAAAAAAAAAAAAAACAf////9/AAAAAAAAAAAAAAAAAAAAAAABdzQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAZ2YAVAmggAAeBmRAIKECZQYA0sEBgHSAAGAMJAAYAwoAasECgFrAQNtg2/wO7D9pZgAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAEpNAABKTQAAamZrZgA=';
  try {
    if (!D2RMM.readSaveFile('test.d2s')) {
      let data;
      if (typeof Buffer !== 'undefined') data = Buffer.from(B64, 'base64');
      else {
        const t = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'; data = [];
        let bits = 0, val = 0;
        for (const ch of B64) { if (ch === '=') break; val = ((val << 6) | t.indexOf(ch)) & 0xffffff; bits += 6; if (bits >= 8) { bits -= 8; data.push((val >> bits) & 255); } }
      }
      D2RMM.writeSaveFile('test.d2s', data);
      console.log('Added the level 90 "test" character');
    }
  } catch (e) { console.log('Could not add the test character: ' + e); }
}

// Rename the boss
const names = tryRead('local\\lng\\strings\\monsters.json');
if (Array.isArray(names)) {
  let n = 0;
  const rename = { Diablo: 'The Barbarian', Andariel: 'The Amazon', Duriel: 'The Paladin', Mephisto: 'The Sorceress', Baal: 'The Necromancer',
    'Megaflow Rectifier': 'The Assassin', 'Siege Boss': 'The Druid' };
  for (const e of names) if (rename[e.Key]) { for (const lang of Object.keys(e)) if (/^[a-z]{2}[A-Z]{2}$/.test(lang)) e[lang] = rename[e.Key]; n++; }
  D2RMM.writeJson('local\\lng\\strings\\monsters.json', names);
  console.log('Renamed Diablo boss entries: ' + n);
}
