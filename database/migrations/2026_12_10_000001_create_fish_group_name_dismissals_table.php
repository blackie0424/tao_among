<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('fish_group_name_dismissals', function (Blueprint $table) {
            $table->id();
            // 去前後空白、轉小寫的名字，與 fish_groups.name_key 同一套規則；長度跟著魚名欄位（255），不受總稱 50 字限制
            $table->string('name_key', 255)->unique();
            $table->timestamp('created_at')->nullable();
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('fish_group_name_dismissals');
    }
};
