idf_component_register(SRCS "main.c" "chip_info.c" "storage.c" "wifi.c" "time_sync.c"
                       PRIV_REQUIRES spi_flash esp_wifi nvs_flash esp_netif
                       INCLUDE_DIRS ".")

littlefs_create_partition_image(storage ../data FLASH_IN_PROJECT)
