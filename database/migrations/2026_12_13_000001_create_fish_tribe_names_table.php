<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fish_tribe_names', function (Blueprint $table) {
            $table->id();
            // 魚被真正刪除時一起刪；軟刪除的魚不會觸發，紀錄保留
            $table->foreignId('fish_id')->constrained('fish')->cascadeOnDelete();
            $table->string('tribe');
            $table->string('name');
            $table->timestamps();
            // 不建唯一索引：判重由服務層鎖魚後以完整字串比對（MySQL 字串比對可能不分大小寫）
            $table->index(['fish_id', 'tribe']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fish_tribe_names');
    }
};
