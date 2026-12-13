<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;

/**
 * 魚名備份：改名稱、部落名稱之前，那條魚當時的 fish.name 與全部部落名稱。每條魚只留最近 5 份。
 */
class FishNameBackup extends Model
{
    public const KEEP = 5;

    public $timestamps = false;

    protected $fillable = ['fish_id', 'fish_name', 'tribe_names', 'created_by', 'created_at'];

    protected $casts = [
        'tribe_names' => 'array',
        'created_at' => 'datetime',
    ];
}
