package org.exarhteam.iitc_mobile

import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Before
import org.junit.Test
import java.io.ByteArrayOutputStream
import java.io.PrintStream

class IITC_DebugHistoryTest {

    private val outContent = ByteArrayOutputStream()
    private val originalOut = System.out

    @Before
    fun setUpStreams() {
        System.setOut(PrintStream(outContent))
    }

    @After
    fun restoreStreams() {
        System.setOut(originalOut)
    }

    @Test
    fun push() {
        val history = IITC_DebugHistory(5)
        history.push("text1")
        history.push("text2")
        history.push("text3")
        history.push("text4")
        history.push("text5")
        history.push("text6")
    }

    @Test
    fun peek_1() {
        val history = IITC_DebugHistory(10)
        assertEquals(history.peek(1), "")
        assertEquals(history.peek(0), "")
        assertEquals(history.peek(-1), "")
        assertEquals(history.peek(100), "")
    }

    @Test
    fun peek_2() {
        val history = IITC_DebugHistory(4)
        history.push("text1")
        history.push("text2")
        history.push("text3")
        assertEquals(history.peek(1), "text2")
        history.push("text4")
        history.push("text5")
        history.push("text6")
        assertEquals(history.peek(1), "text5")
    }

    @Test
    fun display() {
        val history = IITC_DebugHistory(2)
        history.push("text1")
        history.push("text2")
        history.push("text3")
        history.push("text4")
        history.display()
        assertEquals("text4 text3 \n", outContent.toString())
    }

    @Test
    fun size() {
        val history = IITC_DebugHistory(4)
        history.push("text1")
        history.push("text2")
        history.push("text3")
        assertEquals(history.size, 3)
        history.push("text4")
        history.push("text5")
        history.push("text6")
        assertEquals(history.size, 4)
    }

    @Test
    fun getStackArray() {
        val history = IITC_DebugHistory(10)
        history.push("text1")
        history.push("text2")
        history.push("text3")

        val expected = arrayOf("text3", "text2", "text1")
        // The Java test used the deprecated assertEquals(Object[], Object[]), which compares like this.
        assertArrayEquals(expected, history.stackArray)
    }
}
