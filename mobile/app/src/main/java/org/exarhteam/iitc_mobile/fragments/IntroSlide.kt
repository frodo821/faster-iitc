package org.exarhteam.iitc_mobile.fragments

import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.view.ViewGroup
import androidx.fragment.app.Fragment
import org.exarhteam.iitc_mobile.IntroActivity
import org.exarhteam.iitc_mobile.R
import java.util.Locale

class IntroSlide : Fragment() {
    private var layoutResId = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)

        val arguments = arguments
        if (arguments != null && arguments.containsKey(ARG_LAYOUT_RES_ID)) {
            layoutResId = arguments.getInt(ARG_LAYOUT_RES_ID)
        }
    }

    override fun onCreateView(inflater: LayoutInflater, container: ViewGroup?, savedInstanceState: Bundle?): View? =
        inflater.inflate(layoutResId, container, false)

    override fun onViewCreated(view: View, savedInstanceState: Bundle?) {
        val btn = view.findViewById<View>(R.id.appintro_welcome_change_language) ?: return

        if ((activity as IntroActivity).currentLanguage == Locale.ENGLISH) {
            btn.visibility = View.INVISIBLE
        } else {
            btn.setOnClickListener { (activity as IntroActivity).setEnglishLocale() }
        }
    }

    companion object {
        private const val ARG_LAYOUT_RES_ID = "layoutResId"

        @JvmStatic
        fun createInstance(layoutResId: Int): IntroSlide {
            val introSlide = IntroSlide()

            val args = Bundle()
            args.putInt(ARG_LAYOUT_RES_ID, layoutResId)
            introSlide.arguments = args

            return introSlide
        }
    }
}
