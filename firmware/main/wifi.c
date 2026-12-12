#include "wifi.h"

#include "esp_event.h"
#include "esp_log.h"
#include "esp_netif.h"
#include "esp_wifi.h"
#include "freertos/FreeRTOS.h"
#include "freertos/event_groups.h"
#include "nvs_flash.h"
#include "sdkconfig.h"
#include <stdbool.h>

#define WIFI_CONNECTED_BIT BIT0
#define WIFI_FAIL_BIT BIT1
#define WIFI_TIMEOUT_MS 15000

static const char *TAG = "drivesense_wifi";

static EventGroupHandle_t s_wifi_event_group = NULL;
static int s_retry_num = 0;

static esp_err_t init_nvs(void) {
  esp_err_t err = nvs_flash_init();
  if (err == ESP_ERR_NVS_NO_FREE_PAGES ||
      err == ESP_ERR_NVS_NEW_VERSION_FOUND) {
    ESP_ERROR_CHECK(nvs_flash_erase());
    err = nvs_flash_init();
  }
  return err;
}

static void wifi_event_handler(void *arg, esp_event_base_t event_base,
                               int32_t event_id, void *event_data) {
  (void)arg;

  if (event_base == WIFI_EVENT && event_id == WIFI_EVENT_STA_START) {
    esp_wifi_connect();
  } else if (event_base == WIFI_EVENT &&
             event_id == WIFI_EVENT_STA_DISCONNECTED) {
    xEventGroupClearBits(s_wifi_event_group, WIFI_CONNECTED_BIT);
    if (s_retry_num < CONFIG_DRIVESENSE_WIFI_MAX_RETRY) {
      s_retry_num++;
      ESP_LOGW(TAG, "Disconnected, retrying (%d/%d)", s_retry_num,
               CONFIG_DRIVESENSE_WIFI_MAX_RETRY);
      esp_wifi_connect();
    } else {
      ESP_LOGE(TAG, "Failed to connect after %d attempts",
               CONFIG_DRIVESENSE_WIFI_MAX_RETRY);
      xEventGroupSetBits(s_wifi_event_group, WIFI_FAIL_BIT);
    }
  } else if (event_base == IP_EVENT && event_id == IP_EVENT_STA_GOT_IP) {
    const ip_event_got_ip_t *event = (const ip_event_got_ip_t *)event_data;
    ESP_LOGI(TAG, "Connected, IP: " IPSTR, IP2STR(&event->ip_info.ip));
    s_retry_num = 0;
    xEventGroupSetBits(s_wifi_event_group, WIFI_CONNECTED_BIT);
  }
}

esp_err_t wifi_init_sta(void) {
  if (CONFIG_DRIVESENSE_WIFI_SSID[0] == '\0') {
    ESP_LOGI(TAG, "Wi-Fi SSID not configured; running in offline mode");
    return ESP_ERR_INVALID_STATE;
  }

  esp_err_t err = init_nvs();
  if (err != ESP_OK) {
    return err;
  }

  s_wifi_event_group = xEventGroupCreate();
  if (s_wifi_event_group == NULL) {
    return ESP_ERR_NO_MEM;
  }

  ESP_ERROR_CHECK(esp_netif_init());
  ESP_ERROR_CHECK(esp_event_loop_create_default());
  esp_netif_create_default_wifi_sta();

  wifi_init_config_t cfg = WIFI_INIT_CONFIG_DEFAULT();
  ESP_ERROR_CHECK(esp_wifi_init(&cfg));

  ESP_ERROR_CHECK(esp_event_handler_instance_register(
      WIFI_EVENT, ESP_EVENT_ANY_ID, &wifi_event_handler, NULL, NULL));
  ESP_ERROR_CHECK(esp_event_handler_instance_register(
      IP_EVENT, IP_EVENT_STA_GOT_IP, &wifi_event_handler, NULL, NULL));

  wifi_config_t wifi_config = {
      .sta =
          {
              .ssid = CONFIG_DRIVESENSE_WIFI_SSID,
              .password = CONFIG_DRIVESENSE_WIFI_PASSWORD,
              .threshold.authmode =
                  (sizeof(CONFIG_DRIVESENSE_WIFI_PASSWORD) > 1)
                      ? WIFI_AUTH_WPA2_PSK
                      : WIFI_AUTH_OPEN,
          },
  };

  ESP_ERROR_CHECK(esp_wifi_set_mode(WIFI_MODE_STA));
  ESP_ERROR_CHECK(esp_wifi_set_config(WIFI_IF_STA, &wifi_config));
  ESP_ERROR_CHECK(esp_wifi_start());

  ESP_LOGI(TAG, "Connecting to Wi-Fi SSID: %s...", CONFIG_DRIVESENSE_WIFI_SSID);

  EventBits_t bits = xEventGroupWaitBits(
      s_wifi_event_group, WIFI_CONNECTED_BIT | WIFI_FAIL_BIT, pdFALSE, pdFALSE,
      pdMS_TO_TICKS(WIFI_TIMEOUT_MS));

  if (bits & WIFI_CONNECTED_BIT) {
    return ESP_OK;
  }
  if (bits & WIFI_FAIL_BIT) {
    return ESP_FAIL;
  }

  ESP_LOGW(TAG, "Wi-Fi connection timed out after %d ms", WIFI_TIMEOUT_MS);
  return ESP_ERR_TIMEOUT;
}
bool wifi_is_connected(void) {
  if (s_wifi_event_group == NULL) {
    return false;
  }
  return (xEventGroupGetBits(s_wifi_event_group) & WIFI_CONNECTED_BIT) != 0;
}