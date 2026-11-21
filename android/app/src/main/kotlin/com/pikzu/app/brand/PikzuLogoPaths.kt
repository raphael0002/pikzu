package com.pikzu.app.brand

/** Pikzu "Split P" geometry, generated from the master SVGs. Canvas = 256 x 256; mark bounds x 64..192, y 26..230. */
object PikzuLogoPaths {
    const val STEM = "M64 40 A14 14 0 0 1 78 26 H128 V154 H64 Z"
    const val BOWL = "M127 26 H128 A64 64 0 0 1 128 154 H127 Z"
    const val PLAY = "M123.91 67.33 L155.68 85.67 A5 5 0 0 1 155.68 94.33 L123.91 112.67 A5 5 0 0 1 116.41 108.34 L116.41 71.66 A5 5 0 0 1 123.91 67.33 Z"
    const val HEEL = "M128 166 H64 A64 64 0 0 0 128 230 Z"
    /** Static mark: stem + bowl as one shape with the play button cut out (use PathFillType.EvenOdd). */
    const val TOP_WITH_PLAY_HOLE = "M64 40 A14 14 0 0 1 78 26 H128 A64 64 0 0 1 128 154 H64 Z M123.91 67.33 L155.68 85.67 A5 5 0 0 1 155.68 94.33 L123.91 112.67 A5 5 0 0 1 116.41 108.34 L116.41 71.66 A5 5 0 0 1 123.91 67.33 Z"
    const val WORDMARK_RING = "M5 120 A50 50 0 1 1 105 120 A50 50 0 1 1 5 120 Z M35 120 A20 20 0 1 0 75 120 A20 20 0 1 0 35 120 Z"
    val WORDMARK_SOLID = listOf(
        "M5 70 H35 V230 H5 Z",
        "M127 70 H157 V170 H127 Z",
        "M179 14 H209 V170 H179 Z",
        "M238 70 H280.43 L209 141.43 V99 Z",
        "M240 170 H282.43 L219.215 106.785 L198 128 Z",
        "M304.43 70 H384.43 V100 H304.43 Z",
        "M304.43 140 H384.43 V170 H304.43 Z",
        "M346.43 98 H386.43 L342.43 142 H302.43 Z",
        "M406.43 70 H436.43 V121.5 H406.43 Z",
        "M476.43 70 H506.43 V170 H476.43 Z",
        "M436.43 119 L436.43 120 A20 20 0 0 0 476.43 120 L476.43 119 L506.43 119 L506.43 120 A50 50 0 0 1 406.43 120 L406.43 119 Z"
    )
    const val WORDMARK_DOT = "M157 22 H127 A30 30 0 0 0 157 52 Z"
    const val WORDMARK_WIDTH = 511.43f
    const val CENTER_X = 128f   // bowl hinge / play centre
    const val CENTER_Y = 90f
    const val STEM_BOTTOM = 154f
    const val HEEL_TOP = 166f
    const val MARK_TOP = 26f
    const val MARK_BOTTOM = 230f
    const val DOT_PIVOT_X = 157f            // corner of the i-dot (mini heel)
    const val DOT_PIVOT_Y = 22f
}
