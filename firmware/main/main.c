#include "cJSON.h"
#include "esp_chip_info.h"
#include "esp_err.h"
#include "esp_flash.h"
#include "esp_log.h"
#include "esp_system.h"
#include "freertos/FreeRTOS.h"
#include "freertos/task.h"
#include "led_strip.h"
#include "sdkconfig.h"
#include "storage.h"
#include "wifi.h"
#include <inttypes.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>

#define LED_GPIO 21
#define LED_BRIGHTNESS 32

static const char *TAG = "drivesense";

static void print_chip_info(void) {
  esp_chip_info_t chip_info;
  uint32_t flash_size = 0;
  esp_chip_info(&chip_info);

  printf("This is %s chip with %d CPU core(s), %s%s%s%s, ", CONFIG_IDF_TARGET,
         chip_info.cores,
         (chip_info.features & CHIP_FEATURE_WIFI_BGN) ? "WiFi/" : "",
         (chip_info.features & CHIP_FEATURE_BT) ? "BT" : "",
         (chip_info.features & CHIP_FEATURE_BLE) ? "BLE" : "",
         (chip_info.features & CHIP_FEATURE_IEEE802154)
             ? ", 802.15.4 (Zigbee/Thread)"
             : "");

  unsigned major_rev = chip_info.revision / 100;
  unsigned minor_rev = chip_info.revision % 100;
  printf("silicon revision v%u.%u, ", major_rev, minor_rev);

  if (esp_flash_get_size(NULL, &flash_size) != ESP_OK) {
    printf("Get flash size failed\n");
    return;
  }

  printf("%" PRIu32 "MB %s flash\n", flash_size / (uint32_t)(1024 * 1024),
         (chip_info.features & CHIP_FEATURE_EMB_FLASH) ? "embedded"
                                                       : "external");
  printf("Minimum free heap size: %" PRIu32 " bytes\n",
         esp_get_minimum_free_heap_size());
}

static led_strip_handle_t init_rgb_led(void) {
  led_strip_config_t strip_config = {
      .strip_gpio_num = LED_GPIO,
      .max_leds = 1,
      .led_model = LED_MODEL_WS2812,
      .color_component_format =
          LED_STRIP_COLOR_COMPONENT_FMT_RGB, /* Waveshare S3-Zero uses RGB, not
                                                GRB */
  };
  led_strip_rmt_config_t rmt_config = {
      .resolution_hz = 10 * 1000 * 1000,
      .flags.with_dma = false,
  };

  led_strip_handle_t led = NULL;
  ESP_ERROR_CHECK(led_strip_new_rmt_device(&strip_config, &rmt_config, &led));
  ESP_ERROR_CHECK(led_strip_clear(led));
  return led;
}

static void set_led_rgb(led_strip_handle_t led, uint8_t r, uint8_t g,
                        uint8_t b) {
  ESP_ERROR_CHECK(led_strip_set_pixel(led, 0, r, g, b));
  ESP_ERROR_CHECK(led_strip_refresh(led));
}

static int parse_dtc_count(const char *json_text) {
  if (json_text == NULL) {
    return -1;
  }

  cJSON *root = cJSON_Parse(json_text);
  if (root == NULL) {
    const char *err = cJSON_GetErrorPtr();
    ESP_LOGE(TAG, "JSON parse error near: %s", err ? err : "(out of memory)");
    return -1;
  }

  const cJSON *device_id = cJSON_GetObjectItemCaseSensitive(root, "device_id");
  const cJSON *vin = cJSON_GetObjectItemCaseSensitive(root, "vin");
  const cJSON *dtc_codes = cJSON_GetObjectItemCaseSensitive(root, "dtc_codes");
  const cJSON *telemetry = cJSON_GetObjectItemCaseSensitive(root, "telemetry");

  if (!cJSON_IsArray(dtc_codes)) {
    ESP_LOGE(TAG, "Missing valid dtc_codes array in JSON");
    cJSON_Delete(root);
    return -1;
  }

  int samples = cJSON_IsArray(telemetry) ? cJSON_GetArraySize(telemetry) : 0;
  int dtc_count = cJSON_GetArraySize(dtc_codes);

  ESP_LOGI(TAG, "Trip: device_id=%s, vin=%s, samples=%d, dtc_count=%d",
           (cJSON_IsString(device_id) && device_id->valuestring)
               ? device_id->valuestring
               : "?",
           (cJSON_IsString(vin) && vin->valuestring) ? vin->valuestring
                                                     : "(none)",
           samples, dtc_count);

  const cJSON *code = NULL;
  cJSON_ArrayForEach(code, dtc_codes) {
    if (cJSON_IsString(code) && code->valuestring != NULL) {
      ESP_LOGW(TAG, "Detected DTC: %s", code->valuestring);
    }
  }

  cJSON_Delete(root);
  return dtc_count;
}

void app_main(void) {
  print_chip_info();
  led_strip_handle_t led = init_rgb_led();

  set_led_rgb(led, 0, 0, LED_BRIGHTNESS);
  if (wifi_init_sta() != ESP_OK) {
    for (int i = 0; i < 2; i++) {
      set_led_rgb(led, LED_BRIGHTNESS, LED_BRIGHTNESS, 0);
      vTaskDelay(pdMS_TO_TICKS(200));
      ESP_ERROR_CHECK(led_strip_clear(led));
      vTaskDelay(pdMS_TO_TICKS(200));
    }
  }

  int dtc_count = -1;
  if (storage_init() == ESP_OK) {
    char *json_text = storage_read_first_json();
    dtc_count = parse_dtc_count(json_text);
    free(json_text);
  }

  while (1) {
    if (dtc_count < 0) {
      set_led_rgb(led, LED_BRIGHTNESS, 0, LED_BRIGHTNESS);
      vTaskDelay(pdMS_TO_TICKS(1000));
    } else if (dtc_count == 0) {
      set_led_rgb(led, 0, LED_BRIGHTNESS, 0);
      vTaskDelay(pdMS_TO_TICKS(1000));
    } else {
      for (int i = 0; i < dtc_count; i++) {
        set_led_rgb(led, LED_BRIGHTNESS, 0, 0);
        vTaskDelay(pdMS_TO_TICKS(250));

        ESP_ERROR_CHECK(led_strip_clear(led));
        vTaskDelay(pdMS_TO_TICKS(250));
      }
      vTaskDelay(pdMS_TO_TICKS(2000));
    }
  }
}
