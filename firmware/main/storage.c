#include "storage.h"

#include <stddef.h>
#include "esp_littlefs.h"
#include "esp_log.h"

static const char *TAG = "drivesense_storage";

esp_err_t storage_init(void)
{
    esp_vfs_littlefs_conf_t conf = {
        .base_path = STORAGE_BASE_PATH,
        .partition_label = STORAGE_PARTITION_LABEL,
        .format_if_mount_failed = true,
        .dont_mount = false,
    };

    esp_err_t err = esp_vfs_littlefs_register(&conf);
    if (err != ESP_OK) {
        if (err == ESP_FAIL) {
            ESP_LOGE(TAG, "Failed to mount or format LittleFS");
        } else if (err == ESP_ERR_NOT_FOUND) {
            ESP_LOGE(TAG, "Partition '%s' not found in partition table", STORAGE_PARTITION_LABEL);
        } else {
            ESP_LOGE(TAG, "Failed to initialize LittleFS (%s)", esp_err_to_name(err));
        }
        return err;
    }

    size_t total_bytes = 0;
    size_t used_bytes = 0;
    err = esp_littlefs_info(STORAGE_PARTITION_LABEL, &total_bytes, &used_bytes);
    if (err != ESP_OK) {
        ESP_LOGE(TAG, "Failed to get LittleFS partition info (%s)", esp_err_to_name(err));
        return err;
    }

    size_t free_bytes = (total_bytes >= used_bytes) ? (total_bytes - used_bytes) : 0;
    ESP_LOGI(TAG, "LittleFS mounted at %s: total=%u KB, used=%u KB, free=%u KB",
             STORAGE_BASE_PATH,
             (unsigned)(total_bytes / 1024U),
             (unsigned)(used_bytes / 1024U),
             (unsigned)(free_bytes / 1024U));
    return ESP_OK;
}
