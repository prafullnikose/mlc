if(NOT TARGET kolibri-android::kolibri)
add_library(kolibri-android::kolibri STATIC IMPORTED)
set_target_properties(kolibri-android::kolibri PROPERTIES
    IMPORTED_LOCATION "D:/dev-cache/gradle/caches/9.4.1/transforms/8a3058c18626e99c6984f24bb77ada99/transformed/kolibri-android-0.2.3/prefab/modules/kolibri/libs/android.arm64-v8a/libkolibri.a"
    INTERFACE_INCLUDE_DIRECTORIES "D:/dev-cache/gradle/caches/9.4.1/transforms/8a3058c18626e99c6984f24bb77ada99/transformed/kolibri-android-0.2.3/prefab/modules/kolibri/include"
    INTERFACE_LINK_LIBRARIES ""
)
endif()

