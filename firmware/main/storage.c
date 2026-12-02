#include "storage.h"

#include <dirent.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include "esp_heap_caps.h"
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

static bool has_json_extension(const char *name)
{
    size_t len = strlen(name);
    return len > 5 && strcmp(name + len - 5, ".json") == 0;
}

static char *read_file_to_buffer(const char *path)
{
    FILE *file = fopen(path, "rb");
    if (file == NULL) {
        ESP_LOGE(TAG, "Failed to open %s", path);
        return NULL;
    }

    if (fseek(file, 0, SEEK_END) != 0) {
        fclose(file);
        return NULL;
    }
    long file_size = ftell(file);
    if (file_size <= 0 || fseek(file, 0, SEEK_SET) != 0) {
        ESP_LOGE(TAG, "Invalid or empty file: %s", path);
        fclose(file);
        return NULL;
    }
    size_t size = (size_t)file_size;
    char *buf = heap_caps_malloc(size + 1, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
    if (buf == NULL) {
        buf = malloc(size + 1);
    }
    if (buf == NULL) {
        ESP_LOGE(TAG, "Out of memory for %s (%u bytes)", path, (unsigned)size);
        fclose(file);
        return NULL;
    }
    size_t read_bytes = fread(buf, 1, size, file);
    fclose(file);
    if(read_bytes != size) {
        ESP_LOGE(TAG, "Short read on %s (%u/%u) Bytes", path, (unsigned)read_bytes, (unsigned)size);
        free(buf);
        return NULL;
    }
    buf[size] = '\0';
    ESP_LOGI(TAG, "Loaded %s (%u bytes)", path,(unsigned)size);
    return buf;
}

char *storage_read_first_json(void)
{
    DIR *dir = opendir(STORAGE_BASE_PATH);
    if (dir == NULL) {
        ESP_LOGE(TAG, "Failed to open directory %s", STORAGE_BASE_PATH);
        return NULL;
    }

    struct dirent *entry = NULL;
    while ((entry = readdir(dir)) != NULL) {
        if (entry->d_type == DT_REG && has_json_extension(entry->d_name)) {
            char path[sizeof(STORAGE_BASE_PATH) + 1 + sizeof(entry->d_name)];
            snprintf(path, sizeof(path), "%s/%s", STORAGE_BASE_PATH, entry->d_name);
            closedir(dir);
            return read_file_to_buffer(path);
        }
    }
    
    closedir(dir);
    ESP_LOGW(TAG, "No .json file found in %s", STORAGE_BASE_PATH);
    return NULL;
}