<?php

namespace App\Support;

/**
 * 魚島家人的知識三層（#285）：飲食分類、處理方式兩題各自判斷。
 * 田調（這個部落的記錄）→ 玩家多數（口氣不確定）→ 沒有（請玩家回家問老人家）。
 * 講田調時，玩家多數裡跟田調不同的值另加「也有人說…」。只用田調的飲食分類與處理方式，不碰備註與來源。
 */
final class IslandFamilyKnowledge
{
    public const SOURCE_FIELD = 'field';

    public const SOURCE_PLAYERS = 'players';

    public const SOURCE_NONE = 'none';

    /** 田調選項裡不算「有記錄」的佔位值（空值也不算） */
    private const PLACEHOLDERS = ['?', '尚未紀錄'];

    private const UNNAMED = '這條還沒有名字的魚';

    private const NOT_EATEN = '不食用';

    private const ASK_ELDER = '你回家問問老人家，再回來告訴我。';

    /**
     * @param  array{food_category: ?string, processing_method: ?string}  $field  田調原值（沒有這一筆時兩題為 null）
     * @param  list<string>  $playerCategories  玩家多數的分類（平手全列）
     * @param  list<string>  $playerMethods  玩家多數的處理方式（平手全列，不含「我不知道」）
     * @return array{line: string, rows: list<array{question: string, values: list<string>, source: string}>}
     */
    public static function answer(?string $fishName, string $tribe, array $field, array $playerCategories, array $playerMethods): array
    {
        $rows = [
            self::row('food_category', self::valid($field['food_category'], config('fish_options.food_categories')), $playerCategories),
            self::row('processing_method', self::valid($field['processing_method'], config('fish_options.processing_methods')), $playerMethods),
        ];
        $name = $fishName ?? self::UNNAMED;

        if ($rows[0]['source'] === self::SOURCE_NONE && $rows[1]['source'] === self::SOURCE_NONE) {
            return ['line' => "這是 {$name}。這條魚我不太清楚，".self::ASK_ELDER, 'rows' => $rows];
        }

        $line = "這是 {$name}。".self::categoryClause($rows[0], $tribe).'；'.self::methodClause($rows[1]).'。';
        $line .= self::alsoSaid($rows[0], $playerCategories, 'category').self::alsoSaid($rows[1], $playerMethods, 'method');
        if (in_array(self::SOURCE_NONE, array_column($rows, 'source'), true)) {
            $line .= '不清楚的，'.self::ASK_ELDER;
        }

        return ['line' => $line, 'rows' => $rows];
    }

    /**
     * #297 這個部落的田調有沒有記錄：飲食分類或處理方式至少一題有記錄（判斷同 answer 的田調層）。
     *
     * @param  array{food_category: ?string, processing_method: ?string}  $field
     */
    public static function hasField(array $field): bool
    {
        return self::valid($field['food_category'], config('fish_options.food_categories')) !== null
            || self::valid($field['processing_method'], config('fish_options.processing_methods')) !== null;
    }

    /** 田調值在選項裡、而且不是佔位值才算有記錄；其餘（空值、佔位、選項外）為 null */
    private static function valid(?string $value, array $options): ?string
    {
        return $value !== null && in_array($value, $options, true) && ! in_array($value, self::PLACEHOLDERS, true)
            ? $value
            : null;
    }

    /** @return array{question: string, values: list<string>, source: string} */
    private static function row(string $question, ?string $field, array $players): array
    {
        return match (true) {
            $field !== null => ['question' => $question, 'values' => [$field], 'source' => self::SOURCE_FIELD],
            $players !== [] => ['question' => $question, 'values' => array_values($players), 'source' => self::SOURCE_PLAYERS],
            default => ['question' => $question, 'values' => [], 'source' => self::SOURCE_NONE],
        };
    }

    private static function categoryClause(array $row, string $tribe): string
    {
        $values = implode(' 或 ', $row['values']);

        return match ($row['source']) {
            self::SOURCE_FIELD => "我們 {$tribe} 的記錄，它是 {$values}",
            self::SOURCE_PLAYERS => "我好像聽人說它是 {$values}",
            default => '它算哪一類我不清楚',
        };
    }

    private static function methodClause(array $row): string
    {
        $values = implode(' 或 ', array_map(fn (string $method) => $method === self::NOT_EATEN ? '不吃' : $method, $row['values']));

        return match ($row['source']) {
            self::SOURCE_FIELD => "處理方式的記錄是 {$values}",
            self::SOURCE_PLAYERS => "處理方式好像聽說是 {$values}",
            default => '怎麼處理我也不清楚',
        };
    }

    /** 講田調時，玩家多數裡跟田調不同的值 */
    private static function alsoSaid(array $row, array $players, string $kind): string
    {
        if ($row['source'] !== self::SOURCE_FIELD) {
            return '';
        }
        $others = array_values(array_diff($players, $row['values']));
        if ($others === []) {
            return '';
        }
        $shown = implode(' 或 ', array_map(fn (string $value) => $value === self::NOT_EATEN && $kind === 'method' ? '不吃' : $value, $others));

        return $kind === 'category' ? "也有人說它是 {$shown}。" : "也有人說處理方式是 {$shown}。";
    }
}
