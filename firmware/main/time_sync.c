#include "time_sync.h"

#include <time.h>

#include "esp_err.h"
#include "esp_log.h"

#include "esp_netif_sntp.h"

#include "freertos/FreeRTOS.h"
#include "freertos/projdefs.h"

static const char *TAG = "drivesense_time";

bool time_sync_get_iso8601_utc(char *buf, size_t buf_len) {
  if (buf == NULL || buf_len == 0) {
    return false;
  }

  time_t now = 0;
  time(&now);
  struct tm utc = {0};
  gmtime_r(&now, &utc);
  if (utc.tm_year < (2016 - 1900)) {
    return false;
  }
  return strftime(buf, buf_len, "%Y-%m-%dT%H:%M:%SZ", &utc) > 0;
}

esp_err_t time_sync_init(void) {
  esp_sntp_config_t config = ESP_NETIF_SNTP_DEFAULT_CONFIG("pool.ntp.org");

  esp_err_t err = esp_netif_sntp_init(&config);
  if (err != ESP_OK) {
    ESP_LOGE(TAG, "Failed to initialize SNTP (%s)", esp_err_to_name(err));
    return err;
  }
  const int max_retries = 5;
  for (int i = 0; i < max_retries; i++) {
    if (esp_netif_sntp_sync_wait(pdMS_TO_TICKS(2000)) == ESP_OK) {
      break;
    }
    ESP_LOGI(TAG, "Waiting for SNTP time sync (%d/%d)...", i + 1, max_retries);
  }
  char ts[32];
  if (time_sync_get_iso8601_utc(ts, sizeof(ts))) {
    ESP_LOGI(TAG, "UTC time synced: %s", ts);
    return ESP_OK;
  }
  ESP_LOGW(TAG, "SNTP time sync timed out");
  return ESP_ERR_TIMEOUT;
}