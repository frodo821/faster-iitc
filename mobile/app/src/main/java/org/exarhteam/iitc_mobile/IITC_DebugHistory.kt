package org.exarhteam.iitc_mobile

class IITC_DebugHistory internal constructor(arraySize: Int) {
    var size = 0
        private set
    private val maxSize = arraySize
    private val stack = Array(maxSize) { "" }

    fun push(a: String) {
        if (maxSize > 0) System.arraycopy(stack, 0, stack, 1, maxSize - 1)
        stack[0] = a
        if (size < maxSize) size++
    }

    fun peek(num: Int): String {
        var item = ""
        if (num in 0 until maxSize) {
            item = stack[num]
        }
        return item
    }

    fun display() {
        for (i in 0 until maxSize) {
            System.out.print(stack[i] + " ")
        }
        System.out.println()
    }

    val stackArray: Array<String>
        get() = stack.copyOfRange(0, size)
}
