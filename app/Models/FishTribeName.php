<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/**
 * 部落對應名稱：這條魚在某個部落的一個叫法（獨立記下的文字，不跟著 fish.name 變）。
 */
class FishTribeName extends Model
{
    protected $fillable = ['fish_id', 'tribe', 'name'];

    public function fish(): BelongsTo
    {
        return $this->belongsTo(Fish::class, 'fish_id');
    }
}
