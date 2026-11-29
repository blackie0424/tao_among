<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

/** #243 魚島網袋的一筆：角色釣起、還不認得的魚與放進的時間。 */
class IslandNetFish extends Model
{
    protected $table = 'island_net_fish';

    protected $fillable = ['island_character_id', 'fish_id', 'netted_at'];

    protected $casts = ['netted_at' => 'datetime'];

    public function fish(): BelongsTo
    {
        return $this->belongsTo(Fish::class);
    }
}
