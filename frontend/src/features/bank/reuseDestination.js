import { stage1Path, stage2Path } from '../../sessionPaths.js';

export function reuseDestination(result) {
  if (result.next_step === 'stage2_config') return stage2Path(result.session_id);
  if (['confirm_source', 'analysis'].includes(result.next_step)) return stage1Path(result.session_id);
  throw new Error('Chưa xác định được bước tiếp theo. Hãy mở lượt từ Dashboard.');
}
