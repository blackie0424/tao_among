<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;
use Illuminate\Database\Eloquent\Relations\HasMany;

/**
 * 魚類總稱：獨立的名稱（不是魚），底下可放多條魚；一條魚最多屬於一個總稱。
 */
class FishGroup extends Model
{
    public const NAME_MAX_LENGTH = 50;

    public const DUPLICATE_NAME_MESSAGE = '這個名稱已經有了（不分大小寫）';

    public const GONE_MESSAGE = '這個總稱已不存在';

    /** 前後要去掉的空白：一般空白、全形空白、不換行空白 */
    private const EDGE_WHITESPACE = '/^[\s\x{3000}\x{00A0}]+|[\s\x{3000}\x{00A0}]+$/u';

    protected $fillable = ['name'];

    public static function normalizeName(?string $name): string
    {
        return preg_replace(self::EDGE_WHITESPACE, '', (string) $name) ?? '';
    }

    /** 不分大小寫的比對用名稱，和資料庫的唯一索引同一個值 */
    public static function keyFor(?string $name): string
    {
        return mb_strtolower(self::normalizeName($name));
    }

    /** 寫入名稱時一併維護 name_key，兩者不會不一致 */
    public function setNameAttribute(?string $value): void
    {
        $this->attributes['name'] = self::normalizeName($value);
        $this->attributes['name_key'] = self::keyFor($value);
    }

    /** 底下的魚（Fish 的軟刪除範圍會讓已刪除的魚自動排除） */
    public function fish(): HasMany
    {
        return $this->hasMany(Fish::class);
    }

    /** 被標成「不是這組」的魚（Fish 的軟刪除範圍會讓已刪除的魚自動排除） */
    public function excludedFish(): BelongsToMany
    {
        return $this->belongsToMany(Fish::class, 'fish_group_exclusions')->withPivot('created_at');
    }
}
