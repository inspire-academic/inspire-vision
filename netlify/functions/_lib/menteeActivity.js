// Mentee activity timestamps (added 2026-11-30), shared by the admin "Gone
// quiet" list (admin-reports.js), the mentor weekly email
// (notify-mentor-staleness.js) and the programme-lead weekly summary
// (notify-admin-weekly.js), so all three agree on who is quiet.
// Reads only (student_id, timestamp) pairs, never what anyone wrote.
const ACTIVITY = [
  ['check_ins', 'created_at'],
  ['journal_entries', 'created_at'],
  ['goals', 'updated_at'],
  ['vocation_reflections', 'updated_at'],
  ['vocation_stage_progress', 'updated_at'],
];

async function fetchMenteeActivity(admin) {
  const lists = await Promise.all(ACTIVITY.map(async ([table, col]) => {
    const { data, error } = await admin.schema('mentorship').from(table).select('student_id, ' + col);
    if (error) throw error;
    return (data || []).map(row => ({ student_id: row.student_id, at: row[col] }));
  }));
  return lists.flat();
}

async function listAllUsers(admin) {
  const users = [];
  for (let page = 1; page <= 5; page++) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    users.push(...data.users);
    if (data.users.length < 200) break;
  }
  return users;
}

module.exports = { fetchMenteeActivity, listAllUsers, ACTIVITY };
