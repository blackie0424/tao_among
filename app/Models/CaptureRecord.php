<?php

namespace App\Models;

use App\Contracts\StorageServiceInterface;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;
use Illuminate\Support\Facades\DB;

class CaptureRecord extends Model
{
    use HasFactory, SoftDeletes;

    protected $fillable = [
        'fish_id',
        'session_id',
        'image_path',
        'tribe',
        'location',
        'capture_method',
        'capture_date',
        'notes',
        'image_position',
        'image_scale',
    ];

    protected $casts = [
        'capture_date' => 'date',
        'image_scale' => 'float',
        'created_at' => 'datetime',
        'updated_at' => 'datetime',
    ];

    protected $appends = [
        'image_url',
    ];

    protected static function booted()
    {
        static::deleting(function ($record) {
            // 立即刪除 Storage 中的圖片檔案
            if ($record->image_path) {
                $storage = app(StorageServiceInterface::class);
                $imageFolder = $storage->getImageFolder();
                $storage->delete($imageFolder.'/'.$record->image_path);
            }
        });
    }

    // 多對一關聯：一筆捕獲紀錄屬於一隻魚
    public function fish(): BelongsTo
    {
        return $this->belongsTo(Fish::class, 'fish_id');
    }

    public function captureSession(): BelongsTo
    {
        return $this->belongsTo(CaptureSession::class, 'session_id');
    }

    /** 捕獲方式精確比對：去前後空白、不分大小寫、整個值相等（among 白天／晚上清單與魚島 #297 共用） */
    public function scopeCaptureMethodIn(Builder $query, array $methods): void
    {
        $query->whereIn(DB::raw('LOWER(TRIM(capture_method))'), array_map('mb_strtolower', $methods));
    }

    // 取得圖片 URL
    public function getImageUrlAttribute()
    {
        if (! $this->image_path) {
            return null;
        }

        $storage = app(\App\Contracts\StorageServiceInterface::class);
        $hasWebp = null;
        if ($this->relationLoaded('fish') && $this->fish) {
            $hasWebp = $this->fish->has_webp ?? null;
        }

        return $storage->getUrl('images', $this->image_path, $hasWebp);
    }
}
