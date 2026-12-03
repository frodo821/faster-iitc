@file:Suppress("DEPRECATION", "OVERRIDE_DEPRECATION") // android.preference, Html.fromHtml(String)

package org.exarhteam.iitc_mobile.prefs

import android.content.Context
import android.preference.Preference
import android.text.Html
import android.text.method.LinkMovementMethod
import android.util.AttributeSet
import android.view.View
import android.view.ViewGroup
import android.widget.TextView
import org.apache.commons.text.StringSubstitutor
import org.exarhteam.iitc_mobile.R

class AboutDialogPreference(context: Context, attrs: AttributeSet?) : Preference(context, attrs) {
    private var mBuildVersion: String? = ""
    private var mIitcVersion: String? = ""

    override fun getView(convertView: View?, parent: ViewGroup?): View {
        /*
         * I found no better way for clickable links in a TextView then using Html.fromHtml(). Linkify
         * is just broken and does not understand html href tags, so let's tag the @string/about_msg
         * with CDATA and use Html.fromHtml() for clickable hrefs with tags.
         */
        val tv = TextView(context)

        fun link(urlRes: Int, title: CharSequence): String =
            String.format(context.getText(R.string.link_template).toString(), context.getText(urlRes), title)

        val valuesMap = HashMap<String, String?>()
        valuesMap["build_version"] = mBuildVersion
        valuesMap["iitc_version"] = mIitcVersion

        valuesMap["cradle_link"] = link(R.string.cradle_url, "cradle")
        valuesMap["fkloft_link"] = link(R.string.fkloft_url, "fkloft")
        valuesMap["giuseppe_lucido_link"] = link(R.string.giuseppe_lucido_url, "Giuseppe Lucido")
        valuesMap["tg_iitc_news_link"] = link(R.string.iitc_tg_news_url, "IITC News")
        valuesMap["tg_iitc_group_link"] = link(R.string.iitc_tg_group_url, "IITC Group")
        valuesMap["reddit_iitc_link"] = link(R.string.iitc_reddit_url, "r/IITC/")
        valuesMap["bugtracker_link"] = link(R.string.iitc_bugtracker_url, context.getText(R.string.bugtracker))
        valuesMap["website_link"] = link(R.string.iitc_website_url, context.getText(R.string.iitc_website))
        valuesMap["github_iitc_link"] = link(R.string.iitc_github_url, context.getText(R.string.iitc_ce_format))
        valuesMap["ISC_license_text"] = context.getText(R.string.ISC_license_text).toString()

        val templateString = context.getText(R.string.pref_about_text).toString()
        val text = StringSubstitutor(valuesMap).replace(templateString)

        tv.text = Html.fromHtml(text)
        tv.movementMethod = LinkMovementMethod.getInstance()

        return tv
    }

    fun setVersions(iitcVersion: String?, buildVersion: String?) {
        mIitcVersion = iitcVersion
        mBuildVersion = buildVersion
    }
}
