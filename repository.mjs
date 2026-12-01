import offline from './w05/offline.json' with {type:'json'};

function readSave(raw) {
  const data = JSON.parse(raw);
  if (data.account && data.character) {
    const {account,character,...meta} = data;
    return {...meta,state:{...character,...account}};
  }
  return {...data,state:{
    life_index:offline.saveDefaults.life_index,legacy_slots:[...offline.saveDefaults.legacy_slots],
    ...data.state,
  }};
}

function writeSave(data) {
  const {state,...meta} = data;
  const {life_index=offline.saveDefaults.life_index,codex,ownedManuals,
    legacy_slots=offline.saveDefaults.legacy_slots,...character} = state;
  return JSON.stringify({...meta,account:{life_index,codex,ownedManuals},character:{...character,legacy_slots}});
}

export function repository(db) {
  return {
    db,
    async list() {
      const rows = await db.prepare('SELECT id, revision, data FROM core_lab_accounts').bind().all();
      return rows.map(row => ({id: row.id, revision: row.revision, data: readSave(row.data)}));
    },
    async read(id) {
      const row = await db.prepare('SELECT revision, data FROM core_lab_accounts WHERE id = ?').bind(id).first();
      return row && {revision: row.revision, data:readSave(row.data)};
    },
    async insert(id, data) {
      await db.prepare('INSERT INTO core_lab_accounts (id,data) VALUES (?,?)').bind(id, writeSave(data)).run();
    },
    async swap(id, revision, data) {
      const result = await db.prepare('UPDATE core_lab_accounts SET revision = revision + 1, data = ? WHERE id = ? AND revision = ?')
        .bind(writeSave(data), id, revision).run();
      return result.meta.changes === 1;
    },
  };
}
