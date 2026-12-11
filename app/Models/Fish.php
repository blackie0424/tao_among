<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Support\Facades\DB;
use Illuminate\Database\Eloquent\SoftDeletes;

// 1. 引入 Attribute
use Illuminate\Database\Eloquent\Casts\Attribute;

// 2. 引入 Service
use App\Contracts\StorageServiceInterface;

class Fish extends Model
{
    use HasFactory, SoftDeletes;

    /**
     * The table associated with the model.
     *
     * @var string
     */
    protected $table = 'fish';

    protected $fillable = ['name', 'image', 'audio_filename', 'display_capture_record_id'];

    protected $appends = ['image_url','audio_url', 'audio_duration', 'display_image_url', 'display_image_framing'];

    protected static function booted()
    {
        static::creating(function ($fish) {
            // 測試有時只給 name，避免因 image NOT NULL 造成例外，預設補上 default.png
            if (empty($fish->image)) {
                $fish->image = 'default.png';
            }
            // has_webp 預設 false（若欄位存在）
            if (property_exists($fish, 'has_webp') && $fish->has_webp === null) {
                $fish->has_webp = false;
            }
        });
        static::deleting(function ($fish) {
            $storage = app(StorageServiceInterface::class);
            
            // 只處理 Fish 自己的圖片檔案
            if ($fish->image && $fish->image !== 'default.png') {
                $imageFolder = $storage->getImageFolder();
                $storage->delete($imageFolder . '/' . $fish->image);
                
                // 如果有 WebP 版本也刪除
                if ($fish->has_webp) {
                    $imageWithoutExt = pathinfo($fish->image, PATHINFO_FILENAME);
                    $webpFolder = $storage->getWebpFolder();
                    $storage->delete($webpFolder . '/' . $imageWithoutExt . '.webp');
                }
            }
            
            // 軟刪除關聯資料
            // 使用 each()->delete() 來觸發每個子模型的 deleting 事件
            // 這樣 FishAudio 和 CaptureRecord 會自動刪除各自的檔案
            $fish->notes()->delete();
            $fish->referenceKnowledge()->delete();
            $fish->audios->each->delete();
            $fish->tribalClassifications()->delete();
            $fish->captureRecords->each->delete();

            // 離開總稱。軟刪除只會寫入 deleted_at／updated_at，改 Model 屬性不會存進資料庫，
            // 所以直接下更新語句；它和刪除在同一個交易裡（見 FishController::destroy、FishMergeService）
            DB::table($fish->getTable())->where($fish->getKeyName(), $fish->getKey())->update(['fish_group_id' => null]);
        });
    }

    // 一對多關聯：一隻魚有多個筆記
    public function notes(): HasMany
    {
        return $this->hasMany(FishNote::class, 'fish_id');
    }

    public function referenceKnowledge(): HasMany
    {
        return $this->hasMany(ReferenceKnowledge::class, 'fish_id');
    }

    // 一對多關聯：一隻魚有多個audio
    public function audios()
    {
        return $this->hasMany(FishAudio::class, 'fish_id');
    }

    // 所屬總稱；空值＝未分組
    public function fishGroup(): BelongsTo
    {
        return $this->belongsTo(FishGroup::class);
    }

    // 一對多關聯：一隻魚有多個部落分類
    public function tribalClassifications(): HasMany
    {
        return $this->hasMany(TribalClassification::class, 'fish_id');
    }

    // 一對多關聯：一隻魚有多個捕獲紀錄
    public function captureRecords(): HasMany
    {
        return $this->hasMany(CaptureRecord::class, 'fish_id');
    }

    // 多對一關聯：使用者選擇的圖鑑展示圖片（參考捕獲紀錄）
    public function displayCaptureRecord()
    {
        return $this->belongsTo(CaptureRecord::class, 'display_capture_record_id');
    }

    // 確保關聯在序列化時保持 camelCase 命名
    protected function serializeDate(\DateTimeInterface $date)
    {
        return $date->format('Y-m-d H:i:s');
    }

    /**
     * 取得圖片的完整 URL
     * 呼叫方式: $fish->image_url
     */
    protected function imageUrl(): Attribute
    {
        return Attribute::make(
            get: function ($value, $attributes) {
                // 處理空值：如果資料庫是 null，就給預設圖檔名
                $filename = $attributes['image'] ?? 'default.png';
                $hasWebp = isset($attributes['has_webp']) ? (bool)$attributes['has_webp'] : false;

                // 呼叫 Service 轉換
                return app(StorageServiceInterface::class)->getUrl('images', $filename, $hasWebp);
            }
        );
    }

    /**
     * 取得聲音檔案的完整 URL
     * 呼叫方式: $fish->audio_url
     */
    protected function audioUrl(): Attribute
    {
        return Attribute::make(
            get: function ($value, $attributes) {
                // 檢查 audio_filename 是否存在且不為 null
                if (!isset($attributes['audio_filename']) || $attributes['audio_filename'] === null) {
                    return null;
                }
                
                return app(StorageServiceInterface::class)->getUrl('audios', $attributes['audio_filename'], null);
            }
        );
    }

    /**
     * 取得主要音檔的時長（毫秒）
     * 呼叫方式: $fish->audio_duration
     *
     * 從 fish_audios 表中查找與 audio_filename 相符的記錄，取得其 duration
     * 如果找不到，回傳 null
     */
    protected function audioDuration(): Attribute
    {
        return Attribute::make(
            get: function ($value, $attributes) {
                // 檢查 audio_filename 是否存在
                if (!isset($attributes['audio_filename']) || $attributes['audio_filename'] === null) {
                    return null;
                }
                
                // 如果 audios 關聯已經預載，從中查找
                if ($this->relationLoaded('audios')) {
                    // name 欄位才是 UUID 檔名（locate 是部落/地區名稱）
                    $audio = $this->audios->firstWhere('name', $attributes['audio_filename']);
                    return $audio ? $audio->duration : null;
                }
                
                // 否則執行單次查詢
                $audio = $this->audios()->where('name', $attributes['audio_filename'])->first();
                return $audio ? $audio->duration : null;
            }
        );
    }

    /**
     * 取得圖鑑要顯示的圖片 URL
     * 優先顯示使用者選擇的捕獲紀錄圖片，否則顯示 Fish 自己的圖片
     * 呼叫方式: $fish->display_image_url
     */
    protected function displayImageUrl(): Attribute
    {
        return Attribute::make(
            get: function () {
                $record = $this->activeDisplayCaptureRecord();

                return $record ? $record->image_url : $this->image_url;
            }
        );
    }

    /**
     * 圖鑑主圖的照片調整值（魚身中心、放大、旋轉）
     * 與 display_image_url 同源：只有照片取自主圖紀錄時才有值，回退到魚本身照片時一律是 null
     */
    protected function displayImageFraming(): Attribute
    {
        return Attribute::make(
            get: fn () => $this->activeDisplayCaptureRecord()?->framing
        );
    }

    /**
     * 目前有效的圖鑑主圖紀錄：已選擇、關聯已預載（避免 N+1）、且未被軟刪除
     */
    private function activeDisplayCaptureRecord(): ?CaptureRecord
    {
        if (! $this->display_capture_record_id || ! $this->relationLoaded('displayCaptureRecord')) {
            return null;
        }

        $record = $this->displayCaptureRecord;

        return $record && ! $record->trashed() ? $record : null;
    }


}
