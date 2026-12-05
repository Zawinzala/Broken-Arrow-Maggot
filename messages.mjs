export const messages = {
    zh: { progress: '正在读取战报', samples: '有效排位', choose: '请选择玩家', empty: '没有找到玩家',
        invalid: '请输入有效的玩家或比赛 ID', not_found: '玩家或战报尚未收录', network: '连接失败，请重试',
        upstream: '数据源暂不可用，请重试', timeout: '读取超时，请重试', rate_limited: '请求过多，请在 {s} 秒后重试',
        unconfigured: '站点尚未连接到战绩服务', unknown: '结果未知', objectives: '占点', contribution: '贡献排名',
        batch: '批量查询', incomplete: '部分战报未能读取，暂不评分', legacy: '刷新以按 BAX 口径重新计算' },
    en: { progress: 'Reading reports', samples: 'Rated matches', choose: 'Choose a player', empty: 'No players found',
        invalid: 'Enter a valid player or match ID', not_found: 'Player or report not found', network: 'Connection failed. Try again.',
        upstream: 'Source unavailable. Try again.', timeout: 'Request timed out. Try again.', rate_limited: 'Rate limited. Try again in {s}s.',
        unconfigured: 'The site has no stats API configured', unknown: 'Unknown result', objectives: 'Objectives', contribution: 'Contribution rank',
        batch: 'Batch lookup', incomplete: 'Some reports could not be loaded. Score pending.', legacy: 'Refresh to recalculate using BAX scoring' },
    ru: { progress: 'Загрузка отчётов', samples: 'Рейтинговые матчи', choose: 'Выберите игрока', empty: 'Игроки не найдены',
        invalid: 'Введите допустимый ID игрока или матча', not_found: 'Игрок или отчёт не найден', network: 'Ошибка соединения. Повторите попытку.',
        upstream: 'Источник недоступен. Повторите попытку.', timeout: 'Время ожидания истекло. Повторите попытку.', rate_limited: 'Слишком много запросов. Повторите через {s} с.',
        unconfigured: 'API статистики не настроен', unknown: 'Результат неизвестен', objectives: 'Захват', contribution: 'Ранг вклада',
        batch: 'Групповой поиск', incomplete: 'Часть отчётов недоступна. Оценка пока не рассчитана.', legacy: 'Обновите для расчёта по правилам BAX' },
    ja: { progress: '戦績を取得中', samples: '有効なランク戦', choose: 'プレイヤーを選択', empty: 'プレイヤーが見つかりません',
        invalid: '有効なプレイヤーIDまたは試合IDを入力してください', not_found: 'プレイヤーまたは戦績が見つかりません', network: '接続できません。再試行してください。',
        upstream: 'データソースに接続できません。再試行してください。', timeout: 'タイムアウトしました。再試行してください。', rate_limited: 'リクエストが集中しています。{s}秒後に再試行してください。',
        unconfigured: '戦績APIが設定されていません', unknown: '結果不明', objectives: '拠点占領', contribution: '貢献順位',
        batch: '一括検索', incomplete: '一部の戦績を取得できないため、評価は保留です。', legacy: '更新してBAX方式で再計算' }
};

export function errorMessage(error, lang) {
    const translations = messages[lang] ?? messages.en;
    return (translations[error?.code] ?? translations.upstream).replace('{s}', error?.retryAfter ?? 30);
}

export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g,
    char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
