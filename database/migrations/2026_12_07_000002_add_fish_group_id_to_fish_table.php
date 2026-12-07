<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('fish', function (Blueprint $table) {
            // 空值＝未分組；總稱被刪時由資料庫設為空
            $table->foreignId('fish_group_id')->nullable()->constrained('fish_groups')->nullOnDelete();
        });
    }

    public function down(): void
    {
        Schema::table('fish', function (Blueprint $table) {
            $table->dropConstrainedForeignId('fish_group_id');
        });
    }
};
