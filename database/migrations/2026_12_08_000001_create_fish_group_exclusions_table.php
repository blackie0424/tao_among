<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fish_group_exclusions', function (Blueprint $table) {
            $table->id();
            // 總稱刪除、魚被真正刪除時，排除紀錄一起刪；軟刪除的魚不會觸發，紀錄保留
            $table->foreignId('fish_group_id')->constrained('fish_groups')->cascadeOnDelete();
            $table->foreignId('fish_id')->constrained('fish')->cascadeOnDelete();
            $table->timestamp('created_at')->nullable();
            $table->unique(['fish_group_id', 'fish_id']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fish_group_exclusions');
    }
};
