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

const ratingLabels = {
    zh: ['神', '大腿', '平均', '小蛆', '大蛆'],
    en: ['Elite', 'Carry', 'Average', 'Grub', 'Maggot'],
    ru: ['Бог', 'Тащер', 'Средний', 'Личинка', 'Опарыш'],
    ja: ['神', 'キャリー', '平均', '小さなウジ', '大きなウジ']
};

export function ratingLabel(score, lang) {
    if (!Number.isFinite(score)) return null;
    const rounded = Math.round(score);
    const tier = [2, 4, 6, 8, Infinity].findIndex(limit => rounded <= limit);
    return (ratingLabels[lang] ?? ratingLabels.en)[tier];
}

export function errorMessage(error, lang) {
    const translations = messages[lang] ?? messages.en;
    return (translations[error?.code] ?? translations.upstream).replace('{s}', error?.retryAfter ?? 30);
}

export const unitMessages = {
    zh: { kills: '最多击杀', losses: '最多死亡', spent: '最多花费', loading: '正在读取单位分数…',
        missing: '暂无数据', zero: '无记录', points: '分', coverage: '场', estimate: '含基础价格估算',
        killsHelp: '该型号击毁的敌方单位总价值', lossesHelp: '该型号阵亡单位的总价值', spentHelp: '该型号的累计出兵投入（含后来回收的单位）' },
    en: { kills: 'Most destroyed', losses: 'Most lost', spent: 'Most spent', loading: 'Loading unit values…',
        missing: 'Replay data unavailable', zero: 'None', points: 'pts', coverage: 'matches', estimate: 'Includes base-cost estimates',
        killsHelp: 'Total value of enemy units destroyed by this type', lossesHelp: 'Total value of this type lost in combat', spentHelp: 'Total deployment cost for this type, including later refunds' },
    ru: { kills: 'Макс. уничтожено', losses: 'Макс. потери', spent: 'Макс. расходы', loading: 'Загрузка стоимости…',
        missing: 'Нет данных повтора', zero: 'Нет', points: 'очк.', coverage: 'матчей', estimate: 'Включает базовые цены',
        killsHelp: 'Стоимость уничтоженных врагов', lossesHelp: 'Стоимость потерянных единиц', spentHelp: 'Затраты на развёртывание с учётом возвращённых единиц' },
    ja: { kills: '撃破価値トップ', losses: '損失価値トップ', spent: '配備費用トップ', loading: 'ユニット価値を取得中…',
        missing: 'リプレイデータなし', zero: '該当なし', points: '点', coverage: '試合', estimate: '基本価格による推定を含む',
        killsHelp: 'この機種が撃破した敵ユニットの合計価値', lossesHelp: 'この機種の損失ユニットの合計価値', spentHelp: 'この機種の配備費用の合計（後に回収したユニットを含む）' }
};

export const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g,
    char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
